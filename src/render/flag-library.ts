/**
 * The flag library: pictures for the ids in `src/core/nation-presets.ts`.
 * Today's states come from the `flag-icons` package (MIT); historic empires from
 * `src/assets/flags/` (Wikimedia Commons, public domain or CC BY-SA, or SVGs drawn by hand). Nothing is drawn in code: an id without a file has no picture
 * (`flagUrl` is undefined); drop `<id>.svg|png|webp` there and the nation appears.
 */
// Every file there is a 3:2 flag: the SVGs from Commons are fitted into 900 x 600 once, when they are added
// (cropped from the hoist side where the emblem sits, or shown whole on a ground), so no flag is ever stretched.
const wikimedia = import.meta.glob<string>('/src/assets/flags/*.{svg,webp,png}', { query: '?url&no-inline', import: 'default', eager: true });
// Only the flags the presets use are bundled.
// prettier-ignore
const modern = import.meta.glob<string>(
  '/node_modules/flag-icons/flags/4x3/{de,at,ch,fr,it,gb,us,cn,ru,tr,br,jp,es,pl,ua,se,pt,ie,nl,be,cz,hu,ro,bg,gr,rs,hr,no,fi,dk,by,lt,lv,ee,sk,is,ba,al,mk,me,xk,si,md,in,mn,kz,ir,sa,pk,id,th,kr,kp,iq,af,vn,ph,mm,bd,uz,my,il,sy,np,lk,eg,ng,za,et,cd,dz,ma,ke,tz,ao,sd,ly,ml,gh,mg,sn,ca,mx,ar,co,pe,cl,ve,cu,bo,ec,py,uy,gt,ni,pa,do,gl,au,nz,pg,lu,li,mc,ad,sm,va,mt,cy,ge,am,az,tm,kg,tj,kh,la,sg,bn,tl,bt,mv,tw,ae,qa,bh,kw,om,ye,jo,lb,ps,tn,ss,so,dj,er,ug,rw,bi,zm,zw,mz,mw,bw,na,ls,sz,cg,ga,gq,cm,cf,td,ne,bf,ci,lr,sl,gn,gw,gm,mr,cv,st,km,mu,sc,bj,tg,eh,hn,sv,cr,bz,jm,ht,bs,bb,tt,ag,dm,gd,lc,vc,kn,gy,sr,fj,sb,vu,ws,to,ki,tv,nr,pw,fm,mh,fo,pr,nc,hk,aq,eu,gb-eng,gb-sct,gb-wls,es-ct,es-pv,es-ga}.svg',
  { query: '?url&no-inline', import: 'default', eager: true },
);

/** Historic nations whose flag is one of the package's pictures. */
export const SAME_FLAG: Record<string, string> = {
  'h-british-empire': 'gb', 'h-england': 'gb-eng', 'h-genoa': 'gb-eng', 'h-scotland': 'gb-sct', 'h-wales': 'gb-wls',
  'h-catalonia': 'es-ct', 'h-basque': 'es-pv', 'h-galicia': 'es-ga', 'h-france-empire': 'fr',
  // The senyera of the Crown of Aragon, the Beylik's flag (Tunisia kept it) and the five crosses Georgia restored in 2004.
  'h-aragon': 'es-ct', 'h-tunis': 'tn', 'h-georgia-kingdom': 'ge',
};

/** Where the picture of a library flag is, or undefined for an id without a real picture. */
export const flagUrl = (id: string): string | undefined =>
  wikimedia[`/src/assets/flags/${id}.svg`] ?? wikimedia[`/src/assets/flags/${id}.webp`] ?? wikimedia[`/src/assets/flags/${id}.png`] ??
  modern[`/node_modules/flag-icons/flags/4x3/${SAME_FLAG[id] ?? id}.svg`];
