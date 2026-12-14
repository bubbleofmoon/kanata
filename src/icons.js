const paths = {
  arrow: 'M3 12h18m-7-7 7 7-7 7',
  back: 'M21 12H3m7-7-7 7 7 7',
  target:'M12 2v4m0 12v4M2 12h4m12 0h4M20 12a8 8 0 1 0-16 0 8 8 0 1 0 16 0M14 12a2 2 0 1 0-4 0 2 2 0 1 0 4 0',
  compass:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M16.5 7.5 14 14l-6.5 2.5L10 10Z',
  plus:'M5 12h14M12 5v14',minus:'M5 12h14',
  up:'m5 15 7-7 7 7', down:'m5 9 7 7 7-7',
  close:'M6 6l12 12M6 18 18 6',
  sound:'M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4',
  muted:'M3 9h4l5-4v14l-5-4H3zm13 1 5 5m0-5-5 5',
  full:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
  exit:'M4 9h5V4m11 5h-5V4M9 20v-5H4m11 5v-5h5',
  help:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M9.4 9a2.7 2.7 0 1 1 4 2.4Q12 12 12 14m0 3v.08',
  mouse:'M5 9a7 7 0 1 1 14 0v6a7 7 0 0 1-14 0zM12 6v4',
  drag:'M8 12V4a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v5-3a1.5 1.5 0 0 1 3 0v4-2a1.5 1.5 0 0 1 3 0v5c0 8-9 9-13 4l-4-6q-1-4 2-3l3 4z'
}
export function icon(el,key) {
  el.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[key]+'"/></svg>'
}
for (const el of document.querySelectorAll('[data-icon]')) icon(el,el.dataset.icon)
