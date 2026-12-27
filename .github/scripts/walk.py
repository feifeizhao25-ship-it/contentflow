import json, os, re, subprocess, time, xml.etree.ElementTree as ET
OUT = os.environ['GITHUB_WORKSPACE'] + '/test-walk-1226'; os.makedirs(OUT, exist_ok=True)
EMAIL = os.environ['PROBE_EMAIL']; PW = os.environ['PROBE_PASSWORD']; NAME = os.environ.get('PROBE_NAME','Probe1226')
PKG = 'com.contentflow.global.contentflow_global'; V = {}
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
def dump():
    run('adb','shell','uiautomator','dump','/sdcard/ui.xml', timeout=30)
    return run('adb','shell','cat','/sdcard/ui.xml', timeout=30).stdout
def ocr_text(n):
    try: return open(f'{OUT}/{n}.ocr.txt',errors='ignore').read()
    except Exception: return ''
def ev_head(n, k=100):
    return ' / '.join([l.strip() for l in ocr_text(n).splitlines() if l.strip()][:3])[:k]
def ocr_has(n, cands):
    try: x = open(f'{OUT}/{n}.ocr.txt',errors='ignore').read().lower()
    except Exception: x=''
    if not x.strip():
        try: x = dump().lower()
        except Exception: x=''
        print(f'OCR-FALLBACK {n} ui_chars={len(x)} head={x[:120]!r}', flush=True)
    return any(c.lower() in x for c in cands)
def hit_list(text, terms):
    low = text.lower()
    return [t for t in terms if t.lower() in low]
def is_login_page(t):
    low = t.lower()
    return ('sign in' in low) or ('welcome back' in low) or ('log in' in low)
def is_home(t):
    low = t.lower()
    if ('sign in' in low) or ('welcome back' in low) or ('create account' in low) or ('log in' in low):
        return False
    return (('dashboard' in low) or ('home' in low)) and (('generate' in low) or ('create' in low) or ('draft' in low) or ('contentflow' in low))
def tapxy(x, y, sleep=2):
    run('adb','shell','input','tap',str(x),str(y), timeout=20); time.sleep(sleep)
def type_text(value):
    run('adb','shell','input','text', value.replace('%','%25').replace(' ','%s'), timeout=20); time.sleep(1)
def type_at(x, y, value):
    tapxy(x, y, 1)
    type_text(value)
def dismiss_kb():
    tapxy(112,1860,1)
def app_resumed():
    o = run('adb','shell','dumpsys','activity','activities', timeout=30)
    for line in o.stdout.splitlines():
        if 'ResumedActivity' in line:
            return (PKG in line), line.strip()
    return False, ''
def wait_for_app(tries=40):
    for i in range(tries):
        ok, line = app_resumed()
        if ok:
            print(f'APP foreground after {i+1} tries: {line}', flush=True); return True
        time.sleep(5)
    print('APP never reached foreground', flush=True); return False
def anr_present():
    try: d = dump()
    except Exception: return False
    return 'responding' in d
def handle_anr(max_tries=3):
    for _ in range(max_tries):
        if not anr_present(): return False
        print('ANR dialog present, tapping Wait', flush=True)
        tapxy(292,1080,1); time.sleep(30)
    return anr_present()
def logcat_diag(tag):
    pid = run('adb','shell','pidof',PKG, timeout=20).stdout.strip()
    print(f'LOGCAT {tag} pid={pid or "not running"}', flush=True)
    o = run('adb','logcat','-d','-s','AndroidRuntime', timeout=30)
    for l in [x for x in o.stdout.splitlines() if x.strip()][-15:]:
        print(f'LOGCAT {tag} {l[:300]}', flush=True)
    ok, line = app_resumed()
    print(f'LOGCAT {tag} resumed={ok} {line}', flush=True)
def prep_device():
    run('adb','shell','wm','size','1080x1920', timeout=20)
    run('adb','shell','wm','density','400', timeout=20)
    run('adb','shell','pm','disable-user','--user','0','com.google.android.apps.nexuslauncher', timeout=20)
    run('adb','shell','pm','disable-user','--user','0','com.android.launcher3', timeout=20)
def launch():
    prep_device()
    r = run('adb','shell','am','start','-W','-n', PKG + '/.MainActivity', timeout=60)
    print(f'AM START rc={r.returncode} out={r.stdout[:300]!r} err={r.stderr[:200]}', flush=True)
    if not wait_for_app():
        print('am start did not bring app forward, retrying with monkey', flush=True)
        run('adb','shell','monkey','-p',PKG,'-c','android.intent.category.LAUNCHER','1', timeout=30)
        wait_for_app(24)
    ok, line = app_resumed()
    print(f'LAUNCH resumed={ok} {line}', flush=True)
    if not ok: logcat_diag('launch')
    time.sleep(10)
    handle_anr()
def ensure_app():
    ok, _ = app_resumed()
    if not ok:
        print('APP not in foreground, relaunching', flush=True)
        launch()
def kb_visible():
    o = run('adb','shell','dumpsys','input_method', timeout=30)
    for line in o.stdout.splitlines():
        if 'mInputMethodWindowVisible' in line:
            return 'true' in line.lower()
    o2 = run('adb','shell','dumpsys','window','windows', timeout=30)
    return 'InputMethod' in o2.stdout
def tap_field(x, y, name):
    for attempt in (1,2):
        tapxy(x, y, 2); time.sleep(1)
        if kb_visible():
            print(f'FIELD {name} focused after tap {attempt}', flush=True); return True
        print(f'FIELD {name} not focused after tap {attempt}', flush=True)
    return False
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
def print_ui(tag):
    try: ns=list(ET.fromstring(dump()).iter('node'))
    except Exception:
        print(f'UI {tag} dump failed', flush=True); return
    items=[]
    for n in ns:
        t=(n.get('text') or '') or (n.get('content-desc') or '')
        if t.strip(): items.append(f"{t.strip()[:40]}@{n.get('bounds','')}")
    print(f'UI {tag} nodes={len(items)}: {items[:30]}', flush=True)
def fill_by_label(labels, value):
    found = tap_text(labels, 8)
    if found:
        print(f'FIELD filled by label {found!r}', flush=True)
        type_text(value); return True
    print(f'FIELD NOT FOUND labels={labels}', flush=True); return False
def do_login(email, password, tag='', require_focus=False):
    if not tap_field(540,1060,'Email'):
        if require_focus:
            print('LOGIN skip: Email field did not focus; not on login page', flush=True); return False
        print('LOGIN Email field did not focus, typing anyway', flush=True)
    type_text(email)
    shot(tag+'02-email-typed')
    dismiss_kb(); ensure_app(); handle_anr()
    tap_field(540,1242,'Password')
    type_text(password)
    shot(tag+'03-password-typed')
    dismiss_kb(); ensure_app(); handle_anr()
    tapxy(540,1630,2)
    shot(tag+'04-after-signin')
    tapxy(540,1630,2)
    shot(tag+'04b-retry-signin')
    return True
def verdict(k, ok, note=''):
    V[k]={'result':ok,'note':note}; print(f'VERDICT {k}={ok} {note}', flush=True)
try:
    t0=time.time(); launch(); time.sleep(3); shot('01-cold-start')
    t01 = ocr_text('01-cold-start')
    verdict('01-cold-start','PASS' if (ocr_has('01-cold-start',['Welcome','Sign in','Log in','Create account','ContentFlow']) and "isn't responding" not in t01) else 'FAIL', f"OCR 01: '{ev_head('01-cold-start')}' cold_start_ms={int((time.time()-t0)*1000)}")
    tap_text(['Create account','Sign up','Create Account'],10) or tapxy(540,1800,2)
    time.sleep(2); shot('02a-register-form'); print_ui('02a')
    fill_by_label(['Full name','Name','Display name'], NAME)
    fill_by_label(['Email'], EMAIL)
    fill_by_label(['Password'], PW)
    fill_by_label(['Confirm password','Confirm Password'], PW)
    tap_text(['Create account','Sign up','Register','Continue'],10) or tapxy(540,1594,2)
    time.sleep(6); shot('02b-after-register'); logcat_diag('register')
    t02 = ocr_text('02b-after-register')
    verdict('02-register','PASS' if is_home(t02) else 'FAIL', f"OCR 02b: '{ev_head('02b-after-register')}' home={is_home(t02)} login_page={is_login_page(t02)}")
    ensure_app()
    tapxy(540,1650,2); time.sleep(2); shot('04a-create'); print_ui('04a')
    type_at(540,700,'Winter wellness tips'); tapxy(540,1500,3); time.sleep(8); shot('04b-after-generate')
    t04 = ocr_text('04b-after-generate')
    verdict('04-create-draft','PASS' if (ocr_has('04b-after-generate',['Draft','Generated','Saved']) and ocr_has('04b-after-generate',['winter','wellness','Content']) and not is_login_page(t04)) else 'FAIL', f"OCR 04b: '{ev_head('04b-after-generate')}' hit={hit_list(t04,['Draft','Generated','Saved','winter','wellness'])}")
    tap_text(['Save Draft','Save draft','Save'],10); time.sleep(3); shot('04c-after-save-draft')
    tapxy(945,300,2); time.sleep(2); shot('03a-profile-menu')
    tap_text(['Sign out','Log out','Sign Out','Log Out'],10); time.sleep(3); shot('03b-after-logout')
    t03b = ocr_text('03b-after-logout')
    logged_out = is_login_page(t03b)
    do_login(EMAIL, PW, tag='r', require_focus=False)
    time.sleep(4); shot('03c-after-relogin')
    t03c = ocr_text('03c-after-relogin')
    verdict('03-logout-relogin','PASS' if (logged_out and is_home(t03c)) else 'FAIL', f"OCR 03b(logout): '{ev_head('03b-after-logout')}' login_page={logged_out}; OCR 03c(relogin): '{ev_head('03c-after-relogin')}' home={is_home(t03c)}")
    ensure_app()
    tapxy(945,300,2); time.sleep(2)
    tap_text(['Pricing','Upgrade','Subscription','Plans','Pro','Billing'],12); time.sleep(3); shot('05-pricing')
    t05 = ocr_text('05-pricing')
    price_ok = (('29' in t05) and ('99' in t05) and ('399' in t05)) or (('Starter' in t05) and ('Pro' in t05) and ('Team' in t05) and any(p in t05 for p in ['29','99','399']))
    verdict('05-pricing','PASS' if (price_ok and not is_login_page(t05)) else 'FAIL', f"OCR 05: '{ev_head('05-pricing')}' hit={hit_list(t05,['29','99','399','Starter','Pro','Team','Free'])}")
    tap_text(['Settings','Profile'],10); time.sleep(2); shot('06a-settings')
    tap_text(['Privacy','Terms','Privacy Policy','Terms of Service','Legal'],12); time.sleep(3); shot('06b-privacy-terms')
    t06a = ocr_text('06a-settings'); t06b = ocr_text('06b-privacy-terms')
    settings_ok = (('Settings' in t06a) or ('Profile' in t06a)) and (('Privacy' in t06a) or ('Terms' in t06a) or ('Privacy' in t06b) or ('Terms' in t06b)) and ('Step 2 of 2' not in t06b)
    verdict('06-settings-legal','PASS' if settings_ok else 'FAIL', f"OCR 06a: '{ev_head('06a-settings')}'; OCR 06b: '{ev_head('06b-privacy-terms')}'")
    run('adb','shell','svc','wifi','disable', timeout=20); run('adb','shell','svc','data','disable', timeout=20)
    run('adb','shell','am','force-stop',PKG, timeout=20); time.sleep(2); launch(); time.sleep(5); shot('07a-offline-relaunch')
    run('adb','shell','svc','wifi','enable', timeout=20); run('adb','shell','svc','data','enable', timeout=20)
    run('adb','shell','am','force-stop',PKG, timeout=20); time.sleep(2); launch(); time.sleep(6); shot('07b-kill-relaunch')
    t07 = ocr_text('07b-kill-relaunch')
    verdict('07-session-restore','PASS' if (is_home(t07) and not is_login_page(t07)) else 'FAIL', f"OCR 07b: '{ev_head('07b-kill-relaunch')}' home={is_home(t07)} login_page={is_login_page(t07)}")
except Exception as e:
    print('WALK ERROR', repr(e), flush=True)
    try: shot('99-error')
    except Exception: pass
with open(f'{OUT}/results.json','w') as f: json.dump(V,f,indent=2,ensure_ascii=False)
lines=['# ContentFlow test-walk 2026-12-26','']
for k in sorted(V): lines.append(f'- {k}: **{V[k]["result"]}** {V[k]["note"]}')
open(f'{OUT}/results.md','w').write('\n'.join(lines)+'\n')
print(json.dumps(V,ensure_ascii=False), flush=True)
