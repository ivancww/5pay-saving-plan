export function exportCustomerView() {
  document.body.classList.add('printing-customer-view');
  window.setTimeout(() => { window.print(); window.setTimeout(() => document.body.classList.remove('printing-customer-view'), 800); }, 40);
}

const POSTER_LIFESTYLES = {
  enjoy: ['享受生活', './assets/lifestyle-enjoy.webp'],
  work: ['自由自主', './assets/lifestyle-work.webp'],
  family: ['實現夢想', './assets/lifestyle-family.webp'],
  future: ['提升生活質素', './assets/lifestyle-future.webp']
};
const posterMoney = value => value == null || value === '' || !Number.isFinite(Number(value)) ? '未填寫' : `HK$ ${Math.round(Number(value)).toLocaleString('en-US')}`;
function posterLines(ctx, text, maxWidth) {
  const lines = []; let line = '';
  for (const char of String(text)) {
    if (char === '\n') { if (line) lines.push(line); line = ''; continue; }
    const next = line + char;
    if (line && ctx.measureText(next).width > maxWidth) { lines.push(line); line = char; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}
function posterImage(src) {
  return new Promise(resolve => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => resolve(null); img.src = src; });
}
export async function exportPosterPng({session, outcome, share = false}) {
  const canvas = document.createElement('canvas'); canvas.width = 1200;
  const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('此裝置不支援圖片匯出');
  const choices = (session.lifestyles || []).filter(key => POSTER_LIFESTYLES[key]);
  const images = await Promise.all(choices.map(key => posterImage(POSTER_LIFESTYLES[key][1])));
  const temp = document.createElement('div'); temp.innerHTML = outcome;
  const textBlocks = [...temp.querySelectorAll('h2, h3, p')].map(node => node.textContent.trim()).filter(Boolean);
  ctx.font = '26px sans-serif';
  const resultLines = textBlocks.flatMap(text => posterLines(ctx, text, 1080));
  canvas.height = Math.max(850, 500 + Math.ceil(choices.length / 2) * 230 + resultLines.length * 38);
  ctx.fillStyle = '#f3f8fa'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#183d56'; ctx.font = 'bold 48px sans-serif'; ctx.fillText('你期望的未來生活', 60, 85);
  ctx.font = '26px sans-serif'; ctx.fillText(`目前 ${session.currentAge ?? '—'} 歲  ·  目標 ${session.targetAge ?? '—'} 歲`, 60, 132);
  ctx.fillText(`期望每月收入 ${posterMoney(session.targetMonthly)}  ·  期望總金額 ${posterMoney(session.targetCapital)}`, 60, 176);
  let y = 208;
  choices.forEach((key, index) => {
    const x = 60 + (index % 2) * 550, top = y + Math.floor(index / 2) * 230;
    ctx.fillStyle = '#e3eef1'; ctx.fillRect(x, top, 520, 175);
    if (images[index]) ctx.drawImage(images[index], x, top, 520, 175);
    ctx.fillStyle = '#183d56'; ctx.font = 'bold 25px sans-serif'; ctx.fillText(POSTER_LIFESTYLES[key][0], x, top + 208);
  });
  y += Math.ceil(choices.length / 2) * 230 + 30;
  ctx.fillStyle = '#183d56'; ctx.font = '26px sans-serif';
  for (const line of resultLines) { ctx.fillText(line, 60, y); y += 38; }
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('圖片編碼失敗');
  const file = new File([blob], 'AVA-Saving-Poster.png', {type:'image/png'});
  if (share && navigator.canShare?.({files:[file]}) && navigator.share) {
    try { await navigator.share({files:[file],title:'我的未來生活'}); return 'shared'; }
    catch (error) { if (error.name === 'AbortError') return 'cancelled'; }
  }
  const url = URL.createObjectURL(blob); const a = document.createElement('a');
  a.href = url; a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'downloaded';
}
