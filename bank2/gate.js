// Сцены, имена и фото лежат в safe.bin под шифром. Ключ в ссылке после решётки, на сервер он не уходит
{
const gate = document.getElementById('gate'), msg = document.getElementById('gate-msg'), inp = document.getElementById('gate-code');
const clean = s => decodeURIComponent(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
let safe;
async function unlock(code) {
  safe = safe || new Uint8Array(await (await fetch('safe.bin', { cache: 'no-cache' })).arrayBuffer());
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: safe.slice(0, 16), iterations: 600000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: safe.slice(16, 28) }, key, safe.slice(28))));
}
async function start(code) {
  gate.classList.remove('no'); gate.classList.add('busy'); let data;
  try { data = await unlock(code); } catch (e) { gate.classList.remove('busy'); gate.classList.add('no'); msg.textContent = safe ? 'Код не подошёл. Проверь, что ссылка скопирована целиком' : 'Сейф не загрузился. Проверь интернет и обнови страницу'; return; }
  const pics = Object.entries(data.photos).map(([name, b64]) => [name, URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/webp' }))]);
  await Promise.all([document.fonts.load('900 40px "Alumni Sans"', 'Кто'), document.fonts.load('500 20px "Golos Text"', 'Кто'), ...pics.map(([, u]) => { const i = new Image(); i.src = u; return i.decode().catch(() => {}); })]);
  // случайная перезагрузка посреди показа вернёт на тот же шаг
  self.claude = { hot: { data: (() => { try { return JSON.parse(sessionStorage.getItem('step2')); } catch { return null; } })(), snapshot(f) { addEventListener('pagehide', () => { try { const s = f(); s.cur > 0 && s.cur < show.beats.length - 1 ? sessionStorage.setItem('step2', JSON.stringify(s)) : sessionStorage.removeItem('step2'); } catch { /* без памяти тоже работает */ } }); } } };
  for (const src of data.js) { const s = document.createElement('script'); s.textContent = pics.reduce((t, [name, u]) => t.split(name).join(u), src); document.body.append(s); }
  gate.classList.add('off'); setTimeout(() => gate.remove(), 400);
}
document.getElementById('gate-form').addEventListener('submit', e => { e.preventDefault(); const c = clean(inp.value); if (c) start(c); });
addEventListener('hashchange', () => { if (document.getElementById('gate')) start(clean(location.hash.slice(1))); });
if (!self.crypto?.subtle) msg.textContent = 'Открой страницу по адресу с https'; else if (location.hash.length > 1) start(clean(location.hash.slice(1))); else inp.focus();
}
