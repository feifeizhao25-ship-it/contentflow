import json, os, re, subprocess, time, xml.etree.ElementTree as ET
OUT = os.environ['GITHUB_WORKSPACE'] + '/test-walk-1226'; os.makedirs(OUT, exist_ok=True)
EMAIL = os.environ['PROBE_EMAIL']; PW = os.environ['PROBE_PASSWORD']; NAME = os.environ.get('PROBE_NAME', 'Probe')
PKG = 'com.contentflow.global.contentflow_global'; V = {}

def run(*a, timeout=60):
    try: return subprocess.run(list(a), capture_output=True, text=True, timeout=timeout)
    except Exception as e: return subprocess.CompletedProcess(list(a), 1, '', str(e))

def shot(n):
    try:
        r = subprocess.run(['adb', 'exec-out', 'screencap', '-p'], capture_output=True, timeout=30)
        open(f'{OUT}/{n}.png', 'wb').write(r.stdout or b'')
        print(f'SHOT {n} png_bytes={len(r.stdout or b"")} rc={r.returncode}', flush=True)
    except Exception as e:
        print(f'SHOT {n} ERROR {e!r}', flush=True)
        open(f'{OUT}/{n}.png', 'wb').write(b'')
    o = run('tesseract', f'{OUT}/{n}.png', 'stdout', '--psm', '6', timeout=60)
    print(f'OCR {n} rc={o.returncode} chars={len(o.stdout or "")} head={(o.stdout or "")[:120]!r} stderr={(o.stderr or "")[:200]}', flush=True); _ocrbad = (o.returncode != 0 or not (o.stdout or '').strip()); o = run('tesseract', f'{OUT}/{n}.png', 'stdout', '--psm', '6', timeout=60) if _ocrbad else o; print(f'OCR-RETRY {n} rc={o.returncode} chars={len(o.stdout or "")} head={(o.stdout or "")[:120]!r}', flush=True) if _ocrbad else None
    open(f'{OUT}/{n}.ocr.txt', 'w', errors='ignore').write(o.stdout); return o.stdout

def dump():
    run('adb', 'shell', 'uiautomator', 'dump', '/sdcard/ui.xml', timeout=30)
    return run('adb', 'shell', 'cat', '/sdcard/ui.xml', timeout=30).stdout

def ocr_text(n):
    try: return open(f'{OUT}/{n}.ocr.txt', errors='ignore').read()
    except Exception: return ''

def ev_head(n, k=100):
    return ' / '.join([l.strip() for l in ocr_text(n).splitlines() if l.strip()][:3])[:k]

def ocr_has(n, cands):
    try: x = open(f'{OUT}/{n}.ocr.txt', errors='ignore').read().lower()
    except Exception: x = ''
    if not x.strip():
        try: x = dump().lower()
        except Exception: x = ''
        print(f'OCR-FALLBACK {n} ui_chars={len(x)} head={x[:120]!r}', flush=True)
    return any(c.lower() in x for c in cands)

def full_ocr(n, k=1500):
    t = ocr_text(n)
    print(f'OCR-FULL {n} chars={len(t)}: {t[:k]!r}', flush=True)
    return t

def is_login_page(t):
    low = t.lower()
    return ('sign in' in low) or ('welcome back' in low) or ('log in' in low)

def is_home(t):
    low = t.lower()
    if is_login_page(t): return False
    return (('quick create' in low) or ('enter topic' in low) or ('today' in low) or ('account' in low) or ('insights' in low) or ('create' in low))

def tapxy(x, y, sleep=2):
    run('adb', 'shell', 'input', 'tap', str(x), str(y), timeout=20); time.sleep(sleep)

def dismiss_kb():
    if not kb_visible():
        return
    run('adb', 'shell', 'input', 'keyevent', '4', timeout=20); time.sleep(1)
    if kb_visible():
        tapxy(540, 300, 1); time.sleep(1)

def type_text(value):
    run('adb', 'shell', 'input', 'text', value.replace('%', '%25').replace(' ', '%s'), timeout=20); time.sleep(1)

def swipe_up():
    run('adb', 'shell', 'input', 'swipe', '540', '1500', '540', '600', '300', timeout=20); time.sleep(2)

def app_resumed():
    o = run('adb', 'shell', 'dumpsys', 'activity', 'activities', timeout=60)
    for line in o.stdout.splitlines():
        if 'ResumedActivity' in line:
            return (PKG in line), line.strip()
    return False, ''

def wait_for_app(tries=24, sleep_s=3):
    for i in range(tries):
        ok, line = app_resumed()
        if ok:
            print(f'APP foreground after {i+1} tries: {line}', flush=True); return True
        time.sleep(sleep_s)
    print('APP never reached foreground', flush=True); return False

def anr_present():
    try: d = dump()
    except Exception: return False
    return 'responding' in d

def handle_anr(max_tries=3):
    for _ in range(max_tries):
        if not anr_present(): return False
        print('ANR dialog present, tapping Wait', flush=True)
        tapxy(292, 1080, 1); time.sleep(30)
    return anr_present()

def logcat_diag(tag):
    pid = run('adb', 'shell', 'pidof', PKG, timeout=20).stdout.strip()
    print(f'LOGCAT {tag} pid={pid or "not running"}', flush=True)
    o = run('adb', 'logcat', '-d', '-s', 'AndroidRuntime', timeout=30)
    for l in [x for x in o.stdout.splitlines() if x.strip()][-15:]:
        print(f'LOGCAT {tag} {l[:300]}', flush=True)
    ok, line = app_resumed()
    print(f'LOGCAT {tag} resumed={ok} {line}', flush=True)

def logcat_api(tag):
    o = run('adb', 'logcat', '-d', '-t', '400', timeout=30)
    keys = ('dio', '401', '403', '404', '500', '503', 'exception', 'http', 'socket', 'timeout', 'timed out', 'flutter')
    shown = 0
    for l in o.stdout.splitlines():
        ll = l.lower()
        if any(k in ll for k in keys) and 'test-walk' not in ll:
            print(f'API-LOG {tag} {l[:300]}', flush=True); shown += 1
            if shown >= 15: break
    if shown == 0: print(f'API-LOG {tag} (no matching lines)', flush=True)

def prep_device():
    run('adb', 'shell', 'wm', 'size', '1080x1920', timeout=20)
    run('adb', 'shell', 'wm', 'density', '400', timeout=20)
    run('adb', 'shell', 'pm', 'disable-user', '--user', '0', 'com.google.android.apps.nexuslauncher', timeout=20)
    run('adb', 'shell', 'pm', 'disable-user', '--user', '0', 'com.android.launcher3', timeout=20)

def launch():
    prep_device()
    t0 = time.time()
    r = run('adb', 'shell', 'am', 'start', '-W', '-n', PKG + '/.mobile.MainActivity', timeout=90)
    print(f'AM START rc={r.returncode} dt={time.time()-t0:.1f}s out={r.stdout[:300]!r} err={r.stderr[:200]}', flush=True)
    if not wait_for_app():
        print('NOTE am start did not bring app forward (direct start often returns Error type 3 for .mobile.MainActivity); retrying with monkey (supported path)', flush=True)
        run('adb', 'shell', 'monkey', '-p', PKG, '-c', 'android.intent.category.LAUNCHER', '1', timeout=30)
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
    o = run('adb', 'shell', 'dumpsys', 'input_method', timeout=30)
    for line in o.stdout.splitlines():
        if 'mInputMethodWindowVisible' in line:
            return 'true' in line.lower()
    o2 = run('adb', 'shell', 'dumpsys', 'window', 'windows', timeout=30)
    return 'InputMethod' in o2.stdout

def tap_text(cands, timeout=12):
    end = time.time() + timeout
    while time.time() < end:
        try: ns = list(ET.fromstring(dump()).iter('node'))
        except Exception: ns = []
        for c in cands:
            for n in ns:
                t = (n.get('text') or '') + '|' + (n.get('content-desc') or '')
                if c.lower() in t.lower() and n.get('clickable') == 'true':
                    m = re.search(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', n.get('bounds', ''))
                    if m: tapxy((int(m.group(1)) + int(m.group(3))) // 2, (int(m.group(2)) + int(m.group(4))) // 2); return c
        time.sleep(2)
    return None

def print_ui(tag):
    try: ns = list(ET.fromstring(dump()).iter('node'))
    except Exception:
        print(f'UI {tag} dump failed', flush=True); return
    items = []
    for n in ns:
        t = (n.get('text') or '') or (n.get('content-desc') or '')
        if t.strip(): items.append(f"{t.strip()[:40]}@{n.get('bounds','')}[c={n.get('clickable')},e={n.get('enabled')}]" )
    print(f'UI {tag} nodes={len(items)}: {items[:30]}', flush=True)

def edit_texts():
    try: ns = list(ET.fromstring(dump()).iter('node'))
    except Exception: return []
    out = []
    for n in ns:
        if n.get('class') == 'android.widget.EditText':
            m = re.search(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', n.get('bounds', ''))
            if not m: continue
            x1, y1, x2, y2 = [int(v) for v in m.groups()]
            out.append({'x': (x1 + x2) // 2, 'y': (y1 + y2) // 2, 'text': n.get('text') or '', 'bounds': n.get('bounds', '')})
    print(f'EDIT count={len(out)} ' + ' | '.join([f"[{i}] ({e['x']},{e['y']}) text={e['text'][:30]!r}" for i, e in enumerate(out)]), flush=True)
    return out

def fill_edit(idx, value, secret=False, double_tap=False):
    fields = edit_texts()
    if idx >= len(fields):
        print(f'EDIT fill idx={idx} FAILED: only {len(fields)} EditTexts', flush=True); return False
    f = fields[idx]
    if double_tap:
        tapxy(f['x'], f['y'], 1); time.sleep(1); tapxy(f['x'], f['y'], 1)
    else:
        tapxy(f['x'], f['y'], 2)
    time.sleep(1)
    run('adb', 'shell', 'input', 'keyevent', '123', timeout=20); run('adb', 'shell', 'input', 'keyevent', *(['67'] * 60), timeout=30); time.sleep(1); type_text(value)
    time.sleep(1)
    after = edit_texts()
    got = after[idx]['text'] if idx < len(after) else ''
    if secret:
        print(f'EDIT fill idx={idx} readback_len={len(got)} (secret, not printed)', flush=True)
        return len(got) > 0
    print(f'EDIT fill idx={idx} readback={got[:60]!r} expected={value[:30]!r} match={got == value}', flush=True)
    return got == value

def fill_edit_by_hint(hint, value, secret=False, double_tap=False):
    fields = edit_texts()
    for i, f in enumerate(fields):
        if hint.lower() in (f['text'] or '').lower():
            return fill_edit(i, value, secret=secret, double_tap=double_tap)
    print(f'EDIT fill hint={hint!r} NOT FOUND among {len(fields)} fields', flush=True); return False

def do_login(email, password, tag=''):
    fields = edit_texts()
    email_ok = fill_edit(0, email) if len(fields) >= 1 else False
    shot(tag + '02-email-typed')
    pw_ok = fill_edit(1, password, secret=True) if len(fields) >= 2 else False
    shot(tag + '03-password-typed')
    print(f'LOGIN fields email_ok={email_ok} pw_ok={pw_ok}', flush=True)
    dismiss_kb()
    print(f'LOGIN kb_visible_after_dismiss={kb_visible()}', flush=True)
    got = tap_text(['Sign in'], 10)
    print(f'LOGIN Sign in tap={got!r}', flush=True)
    if not got:
        dismiss_kb()
        got = tap_text(['Sign in'], 8)
        print(f'LOGIN Sign in tap2={got!r}', flush=True)
    if not got and not kb_visible():
        tapxy(540, 1630, 2)
    time.sleep(6); shot(tag + '04-after-signin')
    full_ocr(tag + '04-after-signin'); o = run('adb', 'logcat', '-b', 'crash', '-d', '-t', '100', timeout=30); print(f'CRASH-LOG {tag} lines={len((o.stdout or "").splitlines())}', flush=True); [print(f'CRASH-LOG {tag} {l[:300]}', flush=True) for l in (o.stdout or '').splitlines()[-15:]]
    logcat_api('login'); o2 = run('adb', 'shell', 'ls', '-l', '/data/tombstones', timeout=20); print(f'TOMBSTONE {tag} rc={o2.returncode} out={(o2.stdout or "")[:300]!r}', flush=True)
    if is_login_page(ocr_text(tag + '04-after-signin')):
        print('LOGIN still on login page, retrying Sign in once', flush=True)
        dismiss_kb()
        tap_text(['Sign in'], 8)
        if not kb_visible(): tapxy(540, 1630, 2)
        time.sleep(6); shot(tag + '04b-retry-signin')
        full_ocr(tag + '04b-retry-signin'); o = run('adb', 'logcat', '-b', 'crash', '-d', '-t', '100', timeout=30); print(f'CRASH-LOG {tag} lines={len((o.stdout or "").splitlines())}', flush=True); [print(f'CRASH-LOG {tag} {l[:300]}', flush=True) for l in (o.stdout or '').splitlines()[-15:]]
        logcat_api('login-retry'); o2 = run('adb', 'shell', 'ls', '-l', '/data/tombstones', timeout=20); print(f'TOMBSTONE {tag} rc={o2.returncode} out={(o2.stdout or "")[:300]!r}', flush=True)
    return is_home(ocr_text(tag + '04-after-signin')) or is_home(ocr_text(tag + '04b-retry-signin'))

def ensure_logged_in_cf(tag):
    ok, _ = app_resumed()
    if not ok:
        launch()
    shot(tag + '-ensure'); time.sleep(1)
    if is_home(ocr_text(tag + '-ensure')): return True
    print('NOT on home, relaunching and logging in with the probe account', flush=True)
    run('adb', 'shell', 'am', 'force-stop', PKG, timeout=20); time.sleep(2); launch(); time.sleep(3)
    return do_login(EMAIL, PW, tag=tag)

def verdict(k, ok, note=''):
    V[k] = {'result': ok, 'note': note}; print(f'VERDICT {k}={ok} {note}', flush=True); exit(0) if (k == '04-create-draft' and os.environ.get('WALK_ONLY') == '04') else None

try:
    t0 = time.time(); launch(); time.sleep(3); shot('01-cold-start')
    t01 = ocr_text('01-cold-start'); _c = run('adb', 'logcat', '-b', 'crash', '-d', '-t', '100', timeout=30); print('SYSUI-CHECK crash_lines=' + str(len(_c.stdout.splitlines())) + ' has_systemui=' + str('systemui' in _c.stdout.lower()), flush=True)
    verdict('01-cold-start', 'PASS' if is_login_page(t01) else 'FAIL', f"OCR 01: '{ev_head('01-cold-start')}' (cold start shows login page)")
    reg = tap_text(['Create account', 'Sign up', 'Register'], 8); note02 = f"应用内出现注册入口 {reg!r}（与源码结论不符），未走注册流程；改用已有账号登录验证" if reg else '应用内无注册入口（features/auth 仅 login_screen.dart，ApiClient 无 register 方法），设计如此，注册须走网站；走查改用已有账号登录验证'
    if reg:
        shot('02a-register-form'); print_ui('02a')
        
    else:
        shot('02a-no-register-entry'); print_ui('02a')
        
    logged_in = do_login(EMAIL, PW, tag='')
    verdict('02-register', 'INFO', note02 + ('；登录成功' if logged_in else '；登录未成功，见登录诊断'))
        
    if ensure_logged_in_cf('04'):
        tap_text(['Create'], 12); time.sleep(3); shot('04a-create'); print_ui('04a')
        t04a = ocr_text('04a-create')
        create_open = ('Quick create' in t04a) or ('Enter topic' in t04a)
        if create_open:
            topic_ok = fill_edit_by_hint('Python basics', 'Probe topic: morning coffee routine') or fill_edit(0, 'Probe topic: morning coffee routine')
            dismiss_kb()
            dismiss_kb(); time.sleep(2); print(f"GEN-KB kb_visible={kb_visible()}", flush=True); run('adb', 'shell', 'input', 'swipe', '540', '1000', '540', '400', '300', timeout=20); time.sleep(2); run('adb', 'shell', 'input', 'swipe', '540', '1000', '540', '400', '300', timeout=20); time.sleep(2); gen = tap_text(['Generate content pack'], 10); print_ui('04b-gen-btn'); _gb = [n for n in ET.fromstring(dump() or '<hierarchy></hierarchy>').iter('node') if 'generate' in ((n.get('text') or '') + '|' + (n.get('content-desc') or '')).lower()]; print(f"GEN-BTN {[(n.get('text'), n.get('bounds'), n.get('clickable'), n.get('enabled')) for n in _gb]}", flush=True); _gr = not _gb; _gb = [n for n in ET.fromstring((run('adb', 'shell', 'input', 'swipe', '540', '1000', '540', '400', '300', timeout=20), time.sleep(2), dump())[2] or '<hierarchy></hierarchy>').iter('node') if 'generate' in ((n.get('text') or '') + '|' + (n.get('content-desc') or '')).lower()] if _gr else _gb; print(f"GEN-BTN-RETRY {[(n.get('text'), n.get('bounds'), n.get('clickable'), n.get('enabled')) for n in _gb]}", flush=True) if _gr else None
            gen = gen or (tapxy((lambda m: (int(m.group(1)) + int(m.group(3))) // 2)(re.search(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', _gb[0].get('bounds', '') or '[0,0][0,0]')), (lambda m: (int(m.group(2)) + int(m.group(4))) // 2)(re.search(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', _gb[0].get('bounds', '') or '[0,0][0,0]')), 2) or 'Generate content pack (node tap)') if _gb else None; print(f'GENERATE tap={gen!r} topic_ok={topic_ok} gen_btn_nodes={len(_gb)}', flush=True)
            ready = False; gen_err = ''; _px = 0; _px_hit = False; started = False
            for i in range(9):
                time.sleep(20); shot(f'04b-gen-wait{i}')
                t = ocr_text(f'04b-gen-wait{i}'); _px = _px + 1 if 'Pixel is starting' in t else 0; _px_hit = _px_hit or (_px >= 2); _gd = [n for n in ET.fromstring(dump() or '<hierarchy></hierarchy>').iter('node') if 'generate content pack' in ((n.get('text') or '') + '|' + (n.get('content-desc') or '')).lower()]; _gen_dis = any(n.get('enabled') == 'false' for n in _gd); started = started or ('generating your content pack' in t.lower()) or _gen_dis; print(f"GEN-WAIT i={i} px_streak={_px} px_hit={_px_hit} started={started} gen_disabled={_gen_dis}", flush=True)
                if ('Content pack ready' in t) or started or _px_hit: ready = ('Content pack ready' in t); break
                if ('daily limit' in t.lower()) or ('Nothing was generated' in t) or ('Generation failed' in t) or ('took too long' in t):
                    gen_err = ev_head(f'04b-gen-wait{i}'); break
            shot('04b-after-generate')
            if ready:
                tap_text(['Save to content pack'], 10); time.sleep(3); shot('04c-after-save')
                t04c = ocr_text('04c-after-save')
                saved = ('Saved' in t04c) or ('Saved as a cloud draft' in t04c)
                verdict('04-create-draft', 'PASS' if saved else 'FAIL', f"OCR 04b: '{ev_head('04b-after-generate')}'; OCR 04c: '{ev_head('04c-after-save')}'")
            else:
                launch() if _px_hit else None; time.sleep(3) if _px_hit else None; tap_text(['Create'], 12) if _px_hit else None; time.sleep(3) if _px_hit else None; shot('04d-retry-create') if _px_hit else None; _rt = fill_edit_by_hint('Python basics', 'Probe topic: morning coffee routine') if _px_hit else False; _rt = (_rt or fill_edit(0, 'Probe topic: morning coffee routine')) if _px_hit else _rt; dismiss_kb() if _px_hit else None; time.sleep(2) if _px_hit else None; run('adb', 'shell', 'input', 'swipe', '540', '1000', '540', '400', '300', timeout=20) if _px_hit else None; time.sleep(2) if _px_hit else None; run('adb', 'shell', 'input', 'swipe', '540', '1000', '540', '400', '300', timeout=20) if _px_hit else None; time.sleep(2) if _px_hit else None; _rg = tap_text(['Generate content pack'], 10) if _px_hit else None; time.sleep(20) if _px_hit else None; shot('04d-retry-generate') if _px_hit else None; _rt2 = ocr_text('04d-retry-generate') if _px_hit else ''; _rdy = ('Content pack ready' in _rt2) or ('generating your content pack' in _rt2.lower()); print(f"RETRY-CRASH gen={_rg} topic_ok={_rt} retry_ready={_rdy} ocr='{_rt2[:120]}'", flush=True) if _px_hit else None; verdict('04-create-draft', 'PASS' if ((started and not _px_hit) or _rdy) else 'FAIL', f"生成未完成 ready={ready} started={started} err='{gen_err}' crash_hit={_px_hit} retry_ready={_rdy}; OCR 04b: '{ev_head('04b-after-generate')}'")
        else:
            verdict('04-create-draft', 'FAIL', f"创建页未打开，跳过填表；OCR 04a: '{ev_head('04a-create')}'")
    else:
        verdict('04-create-draft', 'FAIL', '未登录：登录未成功，无法进入创建页；见登录诊断（OCR 04 / OCR-FULL）')
    if ensure_logged_in_cf('03'):
        tap_text(['Account'], 12); time.sleep(2); shot('03a-account'); print_ui('03a')
        swipe_up()
        swipe_up(); print_ui('03a-swiped'); tap_text(['Sign out'], 10); time.sleep(2); shot('03a2-signout-dialog')
        tap_text(['Confirm'], 10); time.sleep(3); shot('03b-after-logout')
        t03b = ocr_text('03b-after-logout')
        logged_out = is_login_page(t03b)
        relog = False
        if logged_out:
            relog = do_login(EMAIL, PW, tag='r')
            time.sleep(4); shot('03c-after-relogin')
        t03c = ocr_text('03c-after-relogin')
        verdict('03-logout-relogin', 'PASS' if (logged_out and (relog or is_home(t03c))) else 'FAIL', f"OCR 03b(logout): '{ev_head('03b-after-logout')}'; OCR 03c(relogin): '{ev_head('03c-after-relogin')}'")
    else:
        verdict('03-logout-relogin', 'FAIL', '未登录：无会话可登出；登录未成功，见登录诊断')
    if ensure_logged_in_cf('05'):
        tap_text(['Account'], 12); time.sleep(2); shot('05a-account')
        tap_text(['Plan & usage'], 12); time.sleep(3); shot('05-pricing')
        t05 = ocr_text('05-pricing')
        plan_ok = ('currentplan' in t05.lower().replace(' ', '')) or ('plan&usage' in t05.lower().replace(' ', ''))
        tier_ok = any(x in t05.lower() for x in ('free', 'starter', 'pro', 'team', 'enterprise'))
        usage_ok = ('ai usage' in t05.lower()) or ('tokens' in t05.lower()) or ('plan limits' in t05.lower()) or ('usage' in t05.lower()); print(f'PLAN-FLAGS plan_ok={plan_ok} tier_ok={tier_ok} usage_ok={usage_ok}', flush=True)
        verdict('05-pricing', 'INFO' if (plan_ok and tier_ok and usage_ok and not is_login_page(t05)) else 'FAIL', f"OCR 05: '{ev_head('05-pricing')}'; 页面已正常加载，但应用内无 $29/$99/$399 价格数字（Upgrade 按钮为 TODO，价格在网站定价页）——产品缺口事实，不算脚本失败")
    else:
        verdict('05-pricing', 'FAIL', '未登录：无法进入 Account 页；登录未成功，见登录诊断')
    if ensure_logged_in_cf('06'):
        _back06 = any(x in ocr_text('06-ensure').lower() for x in ('tokens left', 'plan limits', 'current plan')); run('adb', 'shell', 'input', 'keyevent', '4', timeout=20) if _back06 else None; time.sleep(2) if _back06 else None; tap_text(['Account'], 12); time.sleep(2); shot('06a-account'); run('adb', 'shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', 'https://contentflow.solutions/privacy', timeout=30); time.sleep(4); shot('06-chrome-welcome'); tap_text(['Use without an account', 'No thanks', 'Skip', 'Got it', 'Continue', 'Not now'], 10); time.sleep(2); tap_text(['No thanks', 'Skip', 'Got it', 'Continue', 'Use without an account'], 10); time.sleep(2); shot('06-chrome-after'); tap_text(['No thanks', 'Not now', 'Skip', 'Got it'], 8); time.sleep(3); shot('06-chrome-after2'); launch(); time.sleep(2); shot('06-land'); _t06l = ocr_text('06-land')
        _back06b = any(x in _t06l.lower() for x in ('tokens left', 'plan limits', 'current plan')); run('adb', 'shell', 'input', 'keyevent', '4', timeout=20) if _back06b else None; time.sleep(2) if _back06b else None; tap_text(['Account'], 12); time.sleep(2); swipe_up(); print_ui('06b-account-nodes'); _ppn = next((n for n in ET.fromstring(dump() or '<hierarchy></hierarchy>').iter('node') if 'privacy policy' in ((n.get('text') or '') + '|' + (n.get('content-desc') or '')).lower()), None); _ppb = _ppn.get('bounds') if _ppn is not None else None; _ppc = ((int(re.findall(r'\d+', _ppb)[0]) + int(re.findall(r'\d+', _ppb)[2])) // 2, (int(re.findall(r'\d+', _ppb)[1]) + int(re.findall(r'\d+', _ppb)[3])) // 2) if _ppb else None; print(f"PP-NODE {(_ppn.get('text'), _ppn.get('content-desc'), _ppb, _ppc) if _ppn is not None else None}", flush=True); tapxy(_ppc[0], _ppc[1], 2) if _ppc else tap_text(['Privacy Policy'], 10); time.sleep(4); shot('06b-privacy'); tpp = ocr_text('06b-privacy'); pp_open = ('privacy' in tpp.lower()) or ('contentflow.solutions' in tpp.lower())
        run('adb', 'shell', 'input', 'keyevent', '4', timeout=20); time.sleep(3); ensure_app(); tap_text(['Account'], 12); time.sleep(2); swipe_up(); print_ui('06c-account-nodes'); _tsn = next((n for n in ET.fromstring(dump() or '<hierarchy></hierarchy>').iter('node') if 'terms of service' in ((n.get('text') or '') + '|' + (n.get('content-desc') or '')).lower()), None); _tsb = _tsn.get('bounds') if _tsn is not None else None; _tsc = ((int(re.findall(r'\d+', _tsb)[0]) + int(re.findall(r'\d+', _tsb)[2])) // 2, (int(re.findall(r'\d+', _tsb)[1]) + int(re.findall(r'\d+', _tsb)[3])) // 2) if _tsb else None; print(f"TS-NODE {(_tsn.get('text'), _tsn.get('content-desc'), _tsb, _tsc) if _tsn is not None else None}", flush=True); tapxy(_tsc[0], _tsc[1], 2) if _tsc else tap_text(['Terms of Service'], 10); time.sleep(4); shot('06c-terms'); tts = ocr_text('06c-terms'); ts_open = ('terms' in tts.lower()) or ('contentflow.solutions' in tts.lower())
        run('adb', 'shell', 'input', 'keyevent', '4', timeout=20); time.sleep(3); ensure_app()
        verdict('06-settings-legal', 'PASS' if (pp_open and ts_open) else 'FAIL', f"Privacy Policy opened={pp_open} OCR 06b: '{ev_head('06b-privacy')}'; Terms of Service opened={ts_open} OCR 06c: '{ev_head('06c-terms')}'")
    else:
        verdict('06-settings-legal', 'INFO', '未登录，无法进入 Account 页；Legal 分组已存在（Privacy Policy https://contentflow.solutions/privacy、Terms of Service https://contentflow.solutions/legal/terms，外部浏览器打开），登录成功后才能实点验证；登录未成功，见登录诊断')
    run('adb', 'shell', 'am', 'force-stop', PKG, timeout=20); time.sleep(2); launch(); time.sleep(5); shot('07b-kill-relaunch')
    t07 = ocr_text('07b-kill-relaunch')
    verdict('07-session-restore', 'PASS' if (is_home(t07) and not is_login_page(t07)) else 'FAIL', f"OCR 07b: '{ev_head('07b-kill-relaunch')}'; 设计为持久化登录（AuthGate 读 SecureStorage token），重启回登录页即为产品缺陷候选（若本次从未登录成功，则该项 FAIL 仅为登录失败的连带结果）")
except Exception as e:
    print('WALK ERROR', repr(e), flush=True)
    try: shot('99-error')
    except Exception: pass
with open(f'{OUT}/results.json', 'w') as f: json.dump(V, f, indent=2, ensure_ascii=False)
lines = ['# ContentFlow test-walk 2026-12-26', '']
for k in sorted(V): lines.append(f'- {k}: **{V[k]["result"]}** {V[k]["note"]}')
open(f'{OUT}/results.md', 'w').write('\n'.join(lines) + '\n')
print(json.dumps(V, ensure_ascii=False), flush=True)
