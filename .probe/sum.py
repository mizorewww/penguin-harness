import json,sys,statistics as st
rows=[json.loads(l) for l in open(sys.argv[1])]
for r in rows:
    if 'failed' in r: print('FAILED',r['mode'],r['failed'][:200])
rows=[r for r in rows if 'failed' not in r]
for m in ('main','thread'): print(m,'load',[r['load'] for r in rows if r['mode']==m],'quit',[r['quit'] for r in rows if r['mode']==m])
for k in rows[0]:
    if not isinstance(rows[0][k],dict): continue
    for m in ('main','thread'):
        v=[r[k] for r in rows if r['mode']==m]
        print(f"{k:16}{m:7} took {[x['took'] for x in v]} med {st.median(x['took'] for x in v):.0f} | longest {[x['longest'] or 0 for x in v]} med {st.median(x['longest'] or 0 for x in v):.0f} | p95 {[x['p95'] for x in v]}", {kk:vv for x in v for kk,vv in x.items() if kk in('status','error','errors','apps')})
