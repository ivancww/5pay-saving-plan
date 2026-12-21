export function exportCustomerView() {
  document.body.classList.add('printing-customer-view');
  window.setTimeout(() => { window.print(); window.setTimeout(() => document.body.classList.remove('printing-customer-view'), 800); }, 40);
}

const POSTER_LIFESTYLES = {
  enjoy: ['享受生活', './assets/lifestyle-enjoy.webp'],
  work: ['被動收入', './assets/lifestyle-work.webp'],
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
export function posterCardContent(card) {
  const bankRows=card.matches?.('.summary-bank-card') ? [...card.querySelectorAll('.summary-bank-row')].map(row=>[...row.querySelectorAll('p')].map(cell=>cell.textContent.trim())) : [];
  if (bankRows.length===4) {
    const body=bankRows[0].slice(1).map((time,i)=>`${time} · 只放銀行 ${bankRows[1][i+1]} · 銀行＋Saving Plan ${bankRows[2][i+1]} · 相差 ${bankRows[3][i+1]}`);
    return {title:card.querySelector('h3')?.textContent.trim() || '',body};
  }
  const selected = [...card.querySelectorAll('.summary-mode button[aria-pressed="true"], .summary-strategies button[aria-pressed="true"]')]
    .map(button => button.textContent.trim()).filter(Boolean);
  const body = [...card.querySelectorAll('p')].map(p => p.textContent.trim()).filter(Boolean);
  return { title: card.querySelector('h3')?.textContent.trim() || '', body: [...selected, ...body] };
}
export async function exportPosterPng({session, outcome, labels = {}, images: imageRefs = {}, share = false}) {
  const canvas = document.createElement('canvas'); canvas.width = 1200;
  const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('此裝置不支援圖片匯出');
  const choices = (session.lifestyles || []).filter(key => POSTER_LIFESTYLES[key]);
  const images = await Promise.all(choices.map(key => posterImage(imageRefs[key] ?? POSTER_LIFESTYLES[key][1])));
  const temp = document.createElement('div'); temp.innerHTML = outcome;
  const cardNodes = [...temp.querySelectorAll('.outcome-card')];
  const fullWidth = !!temp.querySelector('.summary-comparison-grid');
  const sections = cardNodes.map(posterCardContent);
  const disclosure = temp.querySelector('.summary-note, .calculation-note')?.textContent.trim() || '';
  ctx.font = '23px sans-serif';
  const cards = sections.map(section => ({...section, lines:section.body.flatMap(text => posterLines(ctx,text,fullWidth?1020:490))}));
  const rows = [];
  const columns=fullWidth?1:2;
  for (let i=0;i<cards.length;i+=columns) rows.push(Math.max(100,...cards.slice(i,i+columns).map(card=>95+card.lines.length*34)));
  const disclaimerLines=posterLines(ctx,disclosure,1060);
  const imageRows=Math.ceil(choices.length/2);
  canvas.height=Math.max(900, 395 + imageRows*245 + rows.reduce((a,b)=>a+b+18,0) + disclaimerLines.length*30 + 110);
  ctx.fillStyle='#edf5f8'; ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='#17445d'; ctx.font='bold 27px sans-serif'; ctx.fillText('AVA SAVING  ·  個人規劃',60,65);
  ctx.font='bold 50px sans-serif'; ctx.fillText('你期望的未來生活',60,130);
  ctx.font='25px sans-serif'; ctx.fillText(`目前 ${session.currentAge ?? '—'} 歲  ·  目標 ${session.targetAge ?? '—'} 歲`,60,175);
  const rounded=(x,y,w,h,r,color)=>{ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();};
  rounded(60,200,1080,110,18,'#ffffff');
  ctx.fillStyle='#547080'; ctx.font='22px sans-serif'; ctx.fillText('期望每月被動收入',85,238);ctx.fillText('期望未來的財富',620,238);
  ctx.fillStyle='#154c6d';ctx.font='bold 28px sans-serif';ctx.fillText(posterMoney(session.targetMonthly),85,280);ctx.fillText(posterMoney(session.targetCapital),620,280);
  let y=340;
  choices.forEach((key,index)=>{
    const x=60+(index%2)*550,top=y+Math.floor(index/2)*245;
    rounded(x,top,520,220,16,'#ffffff');
    if(images[index]) {ctx.save();ctx.beginPath();ctx.roundRect(x+8,top+8,504,164,10);ctx.clip();const im=images[index], scale=Math.min(504/im.width,164/im.height), w=im.width*scale,h=im.height*scale;ctx.fillStyle='#edf5f8';ctx.fillRect(x+8,top+8,504,164);ctx.drawImage(im,x+8+(504-w)/2,top+8+(164-h)/2,w,h);ctx.restore();}
    ctx.fillStyle='#17445d';ctx.font='bold 24px sans-serif';ctx.fillText(labels[key] ?? POSTER_LIFESTYLES[key][0],x+18,top+204);
  });
  y+=imageRows*245+8;ctx.fillStyle='#17445d';ctx.font='bold 31px sans-serif';ctx.fillText('規劃效果',60,y+30);y+=55;
  cards.forEach((card,index)=>{const row=Math.floor(index/columns),x=60+(index%columns)*550;let top=y;for(let i=0;i<row;i++)top+=rows[i]+18;
    const node=cardNodes[index],color=fullWidth?(node.classList.contains('summary-bank-card')?'#cce4df':node.matches('.summary-contribution-card,.summary-part-card')?'#f0eaf8':'#ffffff'):(index===cards.length-1?'#e1f1f3':'#ffffff');
    rounded(x,top,fullWidth?1080:520,rows[row],16,color);ctx.fillStyle=node.classList.contains('summary-bank-card')?'#234d47':'#185776';ctx.font='bold 25px sans-serif';ctx.fillText(card.title,x+20,top+39);ctx.fillStyle=node.classList.contains('summary-bank-card')?'#234d47':'#254454';ctx.font='23px sans-serif';card.lines.forEach((line,n)=>ctx.fillText(line,x+20,top+75+n*34));});
  y+=rows.reduce((a,b)=>a+b+18,0)+20;ctx.fillStyle='#5e737e';ctx.font='21px sans-serif';disclaimerLines.forEach((line,n)=>ctx.fillText(line,60,y+n*30));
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
