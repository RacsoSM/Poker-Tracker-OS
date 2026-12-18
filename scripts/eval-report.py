import json, sys, glob, collections

rows = []
for f in sys.argv[1:]:
    rows += [json.loads(l) for l in open(f) if l.strip()]

def dev(r):
    return 'escritorio' if r['w'] >= 1000 else 'movil'

def check(r):
    t, g = r['truth'], r['got']
    out = {}
    out['clasificada'] = g['kind'] == 'hand'
    if g['kind'] != 'hand':
        return out
    out['posicion'] = g['position'] == t['position']
    out['cartas'] = g['cards'] == t['cards']
    out['cartas (palo)'] = g['cards'][1::2] == t['cards'][1::2]
    out['cartas (numero)'] = g['cards'][0::2] == t['cards'][0::2]
    out['board'] = g['board'] == t['board']
    out['board (n cartas)'] = len(g['board']) == len(t['board'])
    out['resultado'] = g['result'] is not None and abs(g['result'] - t['result']) < 0.005
    out['tipo allin/estudio'] = g['handKind'] == t['handKind']
    if t['handKind'] == 'allin' and t['allin']:
        ga = g['allin'] or {}
        out['allin calle'] = ga.get('street') == t['allin']['street']
        out['allin equity'] = ga.get('heroEquity') is not None and abs(ga['heroEquity'] - t['allin']['heroEquity']) < 0.005
        out['allin bote'] = ga.get('potContested') is not None and abs(ga['potContested'] - t['allin']['potContested']) < 0.005
        out['allin invertido'] = ga.get('heroInvested') is not None and abs(ga['heroInvested'] - t['allin']['heroInvested']) < 0.005
    fields = ['posicion', 'cartas', 'board', 'resultado', 'tipo allin/estudio']
    out['TODO bien'] = all(out[k] for k in fields) and all(out.get(k, True) for k in ['allin calle', 'allin equity', 'allin bote', 'allin invertido'])
    return out

stats = collections.defaultdict(lambda: collections.Counter())
for r in rows:
    c = check(r)
    r['_c'] = c
    for grp in ('total', dev(r)):
        for k, v in c.items():
            stats[grp][k + '|n'] += 1
            stats[grp][k + '|ok'] += int(v)
        stats[grp]['manos'] += 1

keys = ['clasificada', 'TODO bien', 'posicion', 'cartas', 'cartas (palo)', 'cartas (numero)', 'board', 'board (n cartas)', 'resultado', 'tipo allin/estudio', 'allin calle', 'allin equity', 'allin bote', 'allin invertido']
for grp in ('total', 'escritorio', 'movil'):
    s = stats[grp]
    print(f"\n== {grp}: {s['manos']} manos")
    for k in keys:
        n = s[k + '|n']
        if n:
            print(f"  {k:22s} {s[k+'|ok']:4d}/{n:<4d} {100*s[k+'|ok']/n:5.1f}%")

if '-v' in sys.argv[0:1]:
    pass
