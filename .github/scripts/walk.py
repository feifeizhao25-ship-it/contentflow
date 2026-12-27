import json, os, re, subprocess, time, xml.etree.ElementTree as ET
OUT = os.environ['GITHUB_WORKSPACE'] + '/test-walk-1226'; os.makedirs(OUT, exist_ok=True)
EMAIL = os.environ['PROBE_EMAIL']; PW = os.environ['PROBE_PASSWORD']; NAME = os.environ.get('PROBE_NAME','Probe1226')
PKG = 'com.contentflow.global.contentflow_mobile'; V = {}
def run(*a, timeout=60):
    try: return subprocess.run(list(a), capture_output=True, text=True, timeout=timeout)
    except Exception as e: return subprocess.CompletedProcess(list(a), 1, '', str(e))
def shot(n):
    try:
        r = subprocess.run(['adb','exec-out','screencap','-p'], capture_output=True, timeout=30)
        open(f'{OUT}/{n}.png','wb').write(r.stdout or b'')
        print(f'SHOT {n} png_bytes={len(r.stdout or b"")} rc={r.returncode}', flush=True)
    except Exception as e:
        print(f'SHOT {n} ERROR {e!r}', flush=True)
        open(f'{OUT}/{n}.png','wb').write(b'')
    o = run('tesseract', f'{OUT}/{n}.png', 'stdout', '--psm','6', timeout=60)
    print(f'OCR {n} rc={o.returncode} chars={len(o.stdout or "")} head={(o.stdout or "")[:120]!r} stderr={(o.stderr or "")[:200]}', flush=True)
    open(f'{OUT}/{n}.ocr.txt','w',errors='ignore').write(o.stdout); return o.stdout
def ocr_has(n, cands):
    try: x = open(f'{OUT}/{n}.ocr.txt',errors='ignore').read().lower()
    except Exception: x=''
    if not x.strip():
        try: x = dump().lower()
        except Exception: x=''
        print(f'OCR-FALLBACK {n} ui_chars={len(x)} head={x[:120]!r}', flush=True)
    return any(c.lower() in x for c in cands)
def tapxy(x, y, sleep=2):
    run('adb','shell','input','tap',str(x),str(y), timeout=20); time.sleep(sleep)
def type_at(x, y, value):
    tapxy(x, y, 1)
    run('adb','shell','input','text', value.replace(' ','%s').replace('@','%40'), timeout=20); time.sleep(1)
def launch():
    run('adb','shell','monkey','-p',PKG,'-c','android.intent.category.LAUNCHER','1', timeout=30); time.sleep(2)
def dump():
    run('adb','shell','uiautomator','dump','/sdcard/ui.xml', timeout=30)
    return run('adb','shell','cat','/sdcard/ui.xml', timeout=30).stdout
def tap_text(cands, timeout=12):
    end=time.time()+timeout
    while time.time()<end:
        try: ns=list(ET.fromstring(dump()).iter('node'))
        except Exception: ns=[]
        for c in cands:
            for n in ns:
                t=(n.get('text') or '')+'|'+(n.get('content-desc') or '')
                if c.lower() in t.lower() and n.get('clickable')=='true':
                    m=re.search(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', n.get('bounds',''))
                    if m: tapxy((int(m.group(1))+int(m.group(3)))//2,(int(m.group(2))+int(m.group(4)))//2); return c
        time.sleep(2)
    return None
def verdict(k, ok, note=''):
    V[k]={'result':ok,'note':note}; print(f'VERDICT {k}={ok} {note}', flush=True)
try:
    t0=time.time(); launch(); time.sleep(8); shot('01-cold-start')
    verdict('01-cold-start','PASS' if ocr_has('01-cold-start',['Welcome','Sign in','Log in','Create account','ContentFlow','Create']) else 'FAIL', f'cold_start_ms={int((time.time()-t0)*1000)} (OCR, monkey launch)')
    tap_text(['Create account','Sign up','Create Account'],10) or tapxy(540,1800,2)
    time.sleep(2); shot('02a-register-form')
    type_at(540,900,NAME); type_at(540,1064,EMAIL); type_at(540,1242,PW); type_at(540,1420,PW)
    tap_text(['Create account','Sign up','Register','Continue'],10) or tapxy(540,1594,2)
    time.sleep(6); shot('02b-after-register')
    logged=ocr_has('02b-after-register',['Create','Home','Dashboard','Generate','ContentFlow','Draft'])
    verdict('02-register','PASS' if logged else 'FAIL','OCR of 02b-after-register; signup coords are best-effort (play-shots only documents login)')
    tapxy(540,1650,2); time.sleep(2); shot('04a-create')
    type_at(540,700,'Winter wellness tips'); tapxy(540,1500,3); time.sleep(8); shot('04b-after-generate')
    verdict('04-create-draft','PASS' if ocr_has('04b-after-generate',['Draft','Save','Generated','winter','wellness','Content']) else 'FAIL','OCR of 04b-after-generate; topic Winter wellness tips')
    tap_text(['Save Draft','Save draft','Save'],10); time.sleep(3); shot('04c-after-save-draft')
    tapxy(945,300,2); time.sleep(2); shot('03a-profile-menu')
    tap_text(['Sign out','Log out','Sign Out','Log Out'],10); time.sleep(3); shot('03b-after-logout')
    out=ocr_has('03b-after-logout',['Sign in','Log in','Welcome','Create account'])
    type_at(540,1064,EMAIL); type_at(540,1242,PW); tapxy(540,1594,3); time.sleep(6); shot('03c-after-relogin')
    verdict('03-logout-relogin','PASS' if out and ocr_has('03c-after-relogin',['Create','Home','Dashboard','Generate','Draft']) else 'FAIL','OCR of 03b/03c; login coords per play-probe.yml')
    tapxy(945,300,2); time.sleep(2)
    tap_text(['Pricing','Upgrade','Subscription','Plans','Pro','Billing'],12); time.sleep(3); shot('05-pricing')
    verdict('05-pricing','PASS' if ocr_has('05-pricing',['29','99','399','Starter','Pro','Team','Free']) else 'FAIL','expected Free/Starter $29/Pro $99/Team $399; record actual in-app copy')
    tap_text(['Settings','Profile'],10); time.sleep(2); shot('06a-settings')
    tap_text(['Privacy','Terms','Privacy Policy','Terms of Service','Legal'],12); time.sleep(3); shot('06b-privacy-terms')
    verdict('06-settings-legal','PASS' if ocr_has('06b-privacy-terms',['Privacy','Terms']) or ocr_has('06a-settings',['Settings','Profile']) else 'FAIL','OCR of 06a/06b')
    run('adb','shell','svc','wifi','disable', timeout=20); run('adb','shell','svc','data','disable', timeout=20)
    run('adb','shell','am','force-stop',PKG, timeout=20); time.sleep(2); launch(); time.sleep(5); shot('07a-offline-relaunch')
    run('adb','shell','svc','wifi','enable', timeout=20); run('adb','shell','svc','data','enable', timeout=20)
    run('adb','shell','am','force-stop',PKG, timeout=20); time.sleep(2); launch(); time.sleep(6); shot('07b-kill-relaunch')
    verdict('07-session-restore','PASS' if ocr_has('07b-kill-relaunch',['Create','Home','Dashboard','Generate','Draft']) else 'FAIL','OCR of 07b-kill-relaunch')
except Exception as e:
    print('WALK ERROR', repr(e), flush=True)
    try: shot('99-error')
    except Exception: pass
with open(f'{OUT}/results.json','w') as f: json.dump(V,f,indent=2,ensure_ascii=False)
lines=['# ContentFlow test-walk 2026-12-26','']
for k in sorted(V): lines.append(f'- {k}: **{V[k]["result"]}** {V[k]["note"]}')
open(f'{OUT}/results.md','w').write('\n'.join(lines)+'\n')
print(json.dumps(V,ensure_ascii=False), flush=True)
