/**
 * Inlined into <head> by the root layout and run before the page paints, so an interpreter in dark or system mode never sees a light
 * flash. It turns <html data-mode> into <html data-scheme> ("system" asks the device), follows the device when it switches, and
 * follows data-mode when it changes (the Settings picker, or the page re-rendering after a save). Pages without data-mode (agency
 * staff, signed out) get no data-scheme. Kept tiny and dependency-free; tests/settings/schemeScript.test.ts runs it.
 */
export const SCHEME_SCRIPT = `(function(){try{var d=document.documentElement,q=window.matchMedia("(prefers-color-scheme: dark)");function s(){var m=d.getAttribute("data-mode");if(!m){d.removeAttribute("data-scheme");return}d.setAttribute("data-scheme",m==="dark"||(m==="system"&&q.matches)?"dark":"light")}s();new MutationObserver(s).observe(d,{attributes:true,attributeFilter:["data-mode"]});q.addEventListener("change",s)}catch(e){}})();`;
