#!/usr/bin/env python3
"""国内单独部署 compose 与 production compose 的国内服务定义必须一致（除 web-cn 的构建参数）。"""
import sys, yaml, pathlib
root = pathlib.Path(__file__).resolve().parent.parent / 'runtime'
prod = yaml.safe_load((root / 'docker-compose.production.yml').read_text())['services']
cn_file = yaml.safe_load((root / 'docker-compose.cn.yml').read_text())
cn = cn_file['services']
bad = []
for name in ['postgres-cn', 'redis-cn', 'api-cn', 'web-cn']:
    a, b = dict(prod[name]), dict(cn[name])
    if name == 'web-cn':
        a.pop('build', None); b.pop('build', None)
    if a != b:
        bad.append(name)
code = '\n'.join(l.split('#')[0] for l in (root / 'docker-compose.cn.yml').read_text().splitlines())
leak = [s for s in cn if s.endswith('-int')] + [k for k in ('INT_', 'OPENROUTER_API_KEY') if k in code]
if bad or leak:
    print('国内 compose 与 production 不一致：', bad, '；出现国际版内容：', leak); sys.exit(1)
print('国内 compose 与 production 的国内服务一致，且不含国际版服务或变量')
