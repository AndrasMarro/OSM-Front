/**
 * Material Symbols (Apache 2.0, Google) used in the menus and the HUD - only the ones listed here are bundled.
 * `icon(name)` gives the SVG markup, sized by CSS (1em) and drawn in the text colour.
 */
// prettier-ignore
const files = import.meta.glob<string>(
  '/node_modules/@material-symbols/svg-400/rounded/{account_balance,visibility,public,groups,school,flag,tune,swords,map,military_tech,skull,settings,arrow_back,arrow_forward,play_arrow,person,logout,add,close,check,content_copy,link,group_add,search,volume_up,help,download,home,paid,trending_up,block,rocket_launch,factory,castle,anchor,flight,radar,location_city,shield,bolt,account_circle,handshake,trophy,info,edit,menu,pause,restart_alt,upload,delete,crop_free,landscape,hub,stars,coronavirus,explosion,upgrade,shield_with_heart,volunteer_activism,do_not_disturb_on,undo,mail,favorite,balance,brush,format_color_fill,redo,save,fact_check,location_on,zoom_in,zoom_out,fit_screen,speed,crown,diversity_3,timer,view_module,target,casino,stadia_controller,history,campaign,mobile,smart_toy,palette,lock,language,task_alt,storefront,redeem,flag_2,calendar_month,keyboard,sync,music_note,queue_music}.svg',
  { query: '?raw', import: 'default', eager: true },
);
const SVG: Record<string, string> = {};
for (const [path, svg] of Object.entries(files)) {
  SVG[path.slice(path.lastIndexOf('/') + 1, -4)] = svg.replace(/width="48" height="48"/, 'width="1em" height="1em" fill="currentColor" aria-hidden="true"');
}

// The account's currency: a gold bar, seen from the front left. The coin (`paid`) stays the gold earned inside a game.
SVG.gold =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true"><path d="M6.6 8.2 15.4 4.6 20.9 7.1 12 11Z"/><path d="M5.9 9.3 11.4 12 9.6 19.4 2.2 15.6Z" opacity=".62"/><path d="M12.6 12 21.5 8.1 22.6 13.4 10.9 19.4Z" opacity=".85"/></svg>';

/** One symbol per doctrine, for the title screen and the doctrine picker. */
export const DOCTRINE_ICON: Record<string, string> = { industry: 'factory', navy: 'anchor', fortress: 'castle', expansion: 'trending_up', airpower: 'flight', missile: 'rocket_launch', trade: 'handshake' };

export type IconName = keyof typeof SVG & string;
export const icon = (name: string): string => SVG[name] ?? '';
