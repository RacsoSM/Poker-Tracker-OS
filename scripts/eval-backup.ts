// Mide la precisión del OCR contra las manos guardadas de una copia de seguridad descomprimida.
// Cada mano guardada trae su captura y los valores que el usuario dejó (ya corregidos): esa es
// la verdad. Uso:
//   npx tsx scripts/eval-backup.ts <carpeta-del-respaldo> <salida.jsonl> [shard] [shards]
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodePng } from '../src/image/rgba';
import { analyzeFile, type IncomingFile } from '../src/import/pipeline';
import { createOcrEngine, type OcrEngine } from '../src/ocr/engine';
import { nodeOcrPaths } from '../src/ocr/nodePaths';
import { glyphFromString, GLYPH_VERSION, type RankTemplate } from '../src/vision/glyph';
import { loadSeedTemplates } from '../src/vision/seeds';
import type { PartialCard } from '../src/parsers/hand';

const [dir, out, shardArg = '0', shardsArg = '1'] = process.argv.slice(2);
const shard = Number(shardArg);
const shards = Number(shardsArg);
const data = JSON.parse(readFileSync(join(dir, 'data.json'), 'utf8'));
const images = new Map<string, { file: string }>(data.images.map((i: { id: string; file: string }) => [i.id, i]));

// Las mismas plantillas que usa la app hoy: semillas + las aprendidas vigentes.
const templates: RankTemplate[] = [
  ...loadSeedTemplates(),
  ...data.rankTemplates
    .filter((t: { sizeClass: string; v?: number }) => t.sizeClass === 'board' || t.v === GLYPH_VERSION)
    .map((t: { rank: RankTemplate['rank']; sizeClass: RankTemplate['sizeClass']; glyph: string }) => ({ rank: t.rank, sizeClass: t.sizeClass, glyph: glyphFromString(t.glyph) })),
];

const card = (c: PartialCard | { rank: string | null; suit: string | null } | undefined) => (c ? `${c.rank ?? '?'}${c.suit ?? '?'}` : '--');
const cards = (cs: (PartialCard | undefined)[]) => cs.map(card).join('');

// Con OCR_CACHE=<carpeta> se guarda lo que lee Tesseract: volver a medir tras tocar solo las
// reglas tarda segundos en vez de veinte minutos.
const real = await createOcrEngine(nodeOcrPaths());
const cacheDir = process.env.OCR_CACHE;
if (cacheDir) mkdirSync(cacheDir, { recursive: true });
const engine: OcrEngine = {
  async recognize(image, mode) {
    if (!cacheDir) return real.recognize(image, mode);
    const f = join(cacheDir, createHash('sha1').update(image).digest('hex') + '-' + mode + '.json');
    if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8'));
    const words = await real.recognize(image, mode);
    writeFileSync(f, JSON.stringify(words));
    return words;
  },
  terminate: () => real.terminate(),
};
writeFileSync(out, '');
const hands = data.hands.filter((h: { imageId?: string }) => h.imageId && images.has(h.imageId));
for (let i = shard; i < hands.length; i += shards) {
  const h = hands[i];
  const img = images.get(h.imageId)!;
  const bytes = new Uint8Array(readFileSync(join(dir, img.file)));
  const file: IncomingFile = { bytes, mime: 'image/png', lastModified: 0, name: img.file };
  const t0 = Date.now();
  let row: Record<string, unknown>;
  try {
    const a = await analyzeFile(file, { engine, decode: async (f) => decodePng(f.bytes), templates, heroName: data.settings.heroName });
    if (a.kind !== 'hand') {
      row = { kind: a.kind };
    } else {
      const d = a.draft;
      row = {
        kind: 'hand',
        position: d.heroPosition,
        cards: cards(d.heroCards),
        board: cards(d.board),
        result: d.heroResultCny, proven: d.resultProven,
        handKind: d.kind,
        allin: d.allin,
        showdown: d.showdown,
        uncertain: d.uncertain,
      };
    }
  } catch (e) {
    row = { kind: 'error', error: String(e) };
  }
  appendFileSync(
    out,
    JSON.stringify({
      id: h.id,
      image: h.imageId,
      w: a_width(bytes),
      ms: Date.now() - t0,
      truth: { position: h.heroPosition, cards: cards(h.heroCards), board: cards(h.board), result: h.heroResultCny, handKind: h.kind, allin: h.allin ?? null, showdown: h.showdown ?? null },
      got: row,
    }) + '\n',
  );
}
await engine.terminate();

function a_width(b: Uint8Array): number {
  // Ancho del PNG (cabecera IHDR), para separar escritorio y móvil.
  return (b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19];
}
