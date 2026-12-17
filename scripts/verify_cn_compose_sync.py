#!/usr/bin/env python3
"""国内单独部署 compose 与 production compose 的国内服务定义必须一致（除 web-cn 的构建参数）。"""
import re, sys, yaml, pathlib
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

PUBLIC = [
    'NEXT_PUBLIC_ICP_FILING',
    'NEXT_PUBLIC_ALGORITHM_FILING',
    'NEXT_PUBLIC_GENERATIVE_AI_FILING',
    'NEXT_PUBLIC_PSB_FILING',
    'NEXT_PUBLIC_ICP_LICENSE',
    'NEXT_PUBLIC_MODEL_FILING_LIST',
    'NEXT_PUBLIC_SUPPORT_EMAIL',
    'NEXT_PUBLIC_SUPPORT_WECOM_URL',
    'NEXT_PUBLIC_SUPPORT_HOTLINE',
    'NEXT_PUBLIC_SHOW_PENDING_LIBRARY',
]
API_RUNTIME = [
    'CN_TTS_VOICE_FEMALE',
    'CN_TTS_VOICE_MALE',
    'ALIYUN_COSYVOICE_API_KEY',
    'ALIYUN_BAILIAN_API_KEY',
    'CN_SLIDE_VIDEO',
    'WECHAT_OPEN_COMPONENT_APPID',
    'WECHAT_OPEN_COMPONENT_SECRET',
    'WECHAT_OPEN_VERIFY_TOKEN',
    'WECHAT_OPEN_ENCODING_AES_KEY',
    'WECHAT_OPEN_REDIRECT_URI',
]
dockerfile = (root / 'web-cn' / 'Dockerfile').read_text()
example = (root / '.env.production.example').read_text()
web_example = (root / 'web-cn' / '.env.example').read_text()
for key in PUBLIC:
    for label, args in (
        ('cn build', (cn['web-cn'].get('build') or {}).get('args') or {}),
        ('production build', (prod['web-cn'].get('build') or {}).get('args') or {}),
    ):
        if key not in args:
            bad.append(f'{label} missing {key}')
    if key not in (cn['web-cn'].get('environment') or {}):
        bad.append(f'web-cn environment missing {key}')
    if f'ARG {key}' not in dockerfile or f'{key}=${key}' not in dockerfile:
        bad.append(f'Dockerfile missing {key}')
    if f'{key}=' not in web_example:
        bad.append(f'web-cn .env.example missing {key}')
for key in API_RUNTIME:
    if key not in (cn['api-cn'].get('environment') or {}):
        bad.append(f'api-cn environment missing {key}')
    if f'{key}=' not in example:
        bad.append(f'.env.production.example missing {key}')
cn_env_example = root / 'deploy-cn' / 'cn.env.example'
cn_env = cn_env_example.read_text() if cn_env_example.exists() else ''
for key in (
    'WECHAT_OPEN_COMPONENT_APPID',
    'WECHAT_OPEN_COMPONENT_SECRET',
    'WECHAT_OPEN_VERIFY_TOKEN',
    'WECHAT_OPEN_ENCODING_AES_KEY',
    'WECHAT_OPEN_REDIRECT_URI',
):
    if not re.search(rf'^{key}=$', cn_env, re.M):
        bad.append(f'cn.env.example missing empty {key}')
for key in PUBLIC:
    host = 'CN_ICP_FILING=' if key == 'NEXT_PUBLIC_ICP_FILING' else f'{key}='
    if host not in example and f'{key}=' not in example:
        bad.append(f'.env.production.example missing {key}')
db = str(cn['api-cn']['environment'].get('DATABASE_URL') or '')
if not db.startswith('${DATABASE_URL:-postgresql://contentflow_cn:') or 'postgres-cn:5432/contentflow_cn' not in db:
    bad.append('api-cn DATABASE_URL')
if 'DATABASE_URL=' not in example:
    bad.append('.env.production.example missing DATABASE_URL')
if 'CN_ICP_FILING' not in str((cn['web-cn'].get('build') or {}).get('args', {}).get('NEXT_PUBLIC_ICP_FILING')):
    bad.append('ICP build arg lost CN_ICP_FILING')
invented = re.compile(r'ICP备\d|公网安备\d')
for text, name in (
    (dockerfile, 'Dockerfile'),
    (example, 'env example'),
    (web_example, 'web env example'),
    ((root / 'docker-compose.cn.yml').read_text(), 'docker-compose.cn.yml'),
    ((root / 'docker-compose.production.yml').read_text(), 'docker-compose.production.yml'),
):
    if invented.search(text):
        bad.append(f'{name} contains a filing number')

if bad or leak:
    print('国内 compose 与 production 不一致：', bad, '；出现国际版内容：', leak); sys.exit(1)
print('国内 compose 与 production 的国内服务一致，且不含国际版服务或变量')
