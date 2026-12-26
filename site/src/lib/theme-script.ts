/**
 * Synchronous inline <head> script to apply saved or OS color theme before first paint
 * with zero light/dark flash.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var k="liminwall-theme";var v=localStorage.getItem(k);var d=v==="dark"||(v!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);}catch(e){}})();`;

/**
 * Synchronous inline <head> script for the root "/" entry gate.
 * Applies theme and immediately redirects interactive browsers based on saved locale
 * or navigator.languages, while leaving crawlers / JS-disabled browsers on the static
 * bilingual entry gate.
 */
export const ROOT_GATE_SCRIPT = `(function(){try{var tk="liminwall-theme";var tv=localStorage.getItem(tk);var dark=tv==="dark"||(tv!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",dark);if(window.location.search.indexOf("stay=1")!==-1){return;}var lk="liminwall-locale";var saved=localStorage.getItem(lk);if(saved==="ja"||saved==="en"){window.location.replace("/"+saved+"/");return;}var langs=navigator.languages&&navigator.languages.length?navigator.languages:[navigator.language||"en"];for(var i=0;i<langs.length;i++){var l=String(langs[i]||"").toLowerCase();if(l.indexOf("ja")===0){window.location.replace("/ja/");return;}if(l.indexOf("en")===0){window.location.replace("/en/");return;}}window.location.replace("/en/");}catch(e){}})();`;
