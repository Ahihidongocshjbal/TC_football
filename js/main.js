(() => {
  const $ = id => document.getElementById(id);
  const homeView=$("homeView"), placeholderView=$("placeholderView"), rulesView=$("rulesView"), toolView=$("toolView"), teamGateView=$("teamGateView");
  const frame=$("teamFrame"); let currentView="home";
  const storedLang=localStorage.getItem("tfc-language")||"vi", storedTheme=localStorage.getItem("tfc-theme")||"dark";
  function setTheme(theme){const value=theme==="light"?"light":"dark";document.body.dataset.theme=value;$("themeIcon").textContent=value==="dark"?"☀️":"🌙";$("themeLabel").textContent=value==="dark"?siteT("light"):siteT("dark");localStorage.setItem("tfc-theme",value);frame.contentWindow?.postMessage({type:"site-theme",theme:value},"*");}
  function setLanguage(lang){applySiteLanguage(lang);localStorage.setItem("tfc-language",siteLang);$("languageFlag").src=siteLang==="vi"?"./images/homepage/vietnam.png":"./images/homepage/uk.png";$("languageCode").textContent=siteLang==="vi"?"VIE":"ENG";$("themeLabel").textContent=document.body.dataset.theme==="dark"?siteT("light"):siteT("dark");frame.contentWindow?.postMessage({type:"site-language",lang:siteLang},"*");}
  function hideViews(){[homeView,placeholderView,rulesView,toolView,teamGateView].forEach(v=>{if(v)v.hidden=true;});}
  async function showView(view){
    if(view==="team"){
      let admin=false;try{admin=await TFC.isAdmin();}catch(e){}
      if(!admin){view="teamGate";}
    }
    currentView=view;document.body.classList.toggle("is-home",view==="home");hideViews();$("adminShortcut").hidden=view!=="home";
    if(view==="home")homeView.hidden=false;
    if(view==="season"){placeholderView.hidden=false;$("placeholderIcon").textContent="🏆";$("placeholderTitle").textContent=siteT("seasonTitle");}
    if(view==="rules"){rulesView.hidden=false;loadPublishedRules();}
    if(view==="team"){toolView.hidden=false;if(!frame.dataset.loaded){frame.src="./team-draft.html?lang="+siteLang;frame.dataset.loaded="true";}}
    if(view==="teamGate")teamGateView.hidden=false;
    document.querySelectorAll("[data-view]").forEach(btn=>btn.classList.toggle("active",btn.dataset.view===view));window.scrollTo({top:0,behavior:"smooth"});
  }
  async function loadPublishedRules(){try{const html=await TFC.loadRules();if(html){const article=document.querySelector(".rules-content");if(article)article.innerHTML=window.DOMPurify?DOMPurify.sanitize(html):html;}}catch(e){console.warn("Using bundled rules because database could not be reached.",e);}}
  $("themeButton").addEventListener("click",()=>setTheme(document.body.dataset.theme==="dark"?"light":"dark"));
  $("languageButton").addEventListener("click",()=>{const menu=$("languageMenu");menu.hidden=!menu.hidden;$("languageButton").setAttribute("aria-expanded",String(!menu.hidden));});
  document.querySelectorAll(".language-option").forEach(btn=>btn.addEventListener("click",()=>{setLanguage(btn.dataset.lang);$("languageMenu").hidden=true;$("languageButton").setAttribute("aria-expanded","false");}));
  document.addEventListener("click",ev=>{if(!ev.target.closest(".language-wrap")){$("languageMenu").hidden=true;$("languageButton").setAttribute("aria-expanded","false");}});
  document.querySelectorAll("[data-view]").forEach(btn=>btn.addEventListener("click",()=>showView(btn.dataset.view)));
  $("adminShortcut").addEventListener("click",()=>window.location.href="./admin/");
  frame.addEventListener("load",()=>{frame.contentWindow.postMessage({type:"site-language",lang:siteLang},"*");frame.contentWindow.postMessage({type:"site-theme",theme:document.body.dataset.theme},"*");});
  window.addEventListener("message",ev=>{if(ev.data?.type==="team-height"&&Number.isFinite(ev.data.height))frame.style.height=Math.max(850,Math.ceil(ev.data.height))+"px";});
  $("year").textContent=new Date().getFullYear();setLanguage(storedLang);setTheme(storedTheme);showView("home");
})();
