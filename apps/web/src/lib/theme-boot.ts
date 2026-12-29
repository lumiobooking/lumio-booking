/**
 * rt249, rt736 — runs in <head> before the first paint. LIGHT unless the person last here chose dark on this device
 * (lib/theme-choice.ts). ThemeSync then settles it for whoever is signed in.
 */
export const THEME_BOOT_SCRIPT = "try{var t=null;try{t=localStorage.getItem('lumio.theme.v3')}catch(e){}if(t!=='dark'){document.documentElement.dataset.theme='light';}}catch(e){}";
