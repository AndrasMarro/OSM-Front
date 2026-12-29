/**
 * The flag library: pictures for the ids in `src/core/nation-presets.ts`.
 * Today's states come from the `flag-icons` package (MIT); historic empires from Wikimedia Commons
 * (`src/assets/flags/`, public domain or CC BY-SA). Nothing is drawn in code: an id without a file has no picture
 * (`flagUrl` is undefined); drop `<id>.svg|png|webp` there and the nation appears.
 */
// Every file there is a 3:2 flag: the SVGs from Commons are fitted into 900 x 600 once, when they are added
// (cropped from the hoist side where the emblem sits, or shown whole on a ground), so no flag is ever stretched.
const wikimedia = import.meta.glob<string>('/src/assets/flags/*.{svg,webp,png}', { query: '?url', import: 'default', eager: true });
// Only the flags the presets use are bundled.
// prettier-ignore
const modern = import.meta.glob<string>(
  '/node_modules/flag-icons/flags/4x3/{de,at,ch,fr,it,gb,us,cn,ru,tr,br,jp,es,pl,ua,se,pt,ie,nl,be,cz,hu,ro,bg,gr,rs,hr,no,fi,dk,by,lt,lv,ee,sk,is,ba,al,mk,me,xk,si,md,in,mn,kz,ir,sa,pk,id,th,kr,kp,iq,af,vn,ph,mm,bd,uz,my,il,sy,np,lk,eg,ng,za,et,cd,dz,ma,ke,tz,ao,sd,ly,ml,gh,mg,sn,ca,mx,ar,co,pe,cl,ve,cu,bo,ec,py,uy,gt,ni,pa,do,gl,au,nz,pg,aq}.svg',
  { query: '?url', import: 'default', eager: true },
);

/** Where the picture of a library flag is, or undefined for an id without a real picture. */
export const flagUrl = (id: string): string | undefined =>
  wikimedia[`/src/assets/flags/${id}.svg`] ?? wikimedia[`/src/assets/flags/${id}.webp`] ?? wikimedia[`/src/assets/flags/${id}.png`] ?? (id === 'h-british-empire' ? modern['/node_modules/flag-icons/flags/4x3/gb.svg'] : modern[`/node_modules/flag-icons/flags/4x3/${id}.svg`]);
