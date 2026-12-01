(() => {
  const $ = id => document.getElementById(id);
  const homeView=$("homeView"), placeholderView=$("placeholderView"), rulesView=$("rulesView"), toolView=$("toolView");
  const frame=$("teamFrame");
  let currentView="home";
  const storedLang=localStorage.getItem("tfc-language")||"vi";
  const storedTheme=localStorage.getItem("tfc-theme")||"dark";

  function setTheme(theme){
    const value=theme==="light"?"light":"dark";
    document.body.dataset.theme=value;
    $("themeIcon").textContent=value==="dark"?"☀️":"🌙";
    $("themeLabel").textContent=value==="dark"?siteT("light"):siteT("dark");
    localStorage.setItem("tfc-theme",value);
    frame.contentWindow?.postMessage({type:"site-theme",theme:value},"*");
  }
  function setLanguage(lang){
    applySiteLanguage(lang);
    localStorage.setItem("tfc-language",siteLang);
  
    // Update language flag
    $("languageFlag").src = siteLang==="vi"
      ? "./images/homepage/vietnam.png"
      : "./images/homepage/uk.png";
  
    $("languageCode").textContent = siteLang==="vi" ? "VIE" : "ENG";
  
    // Update theme label
    $("themeLabel").textContent = document.body.dataset.theme==="dark"
      ? siteT("light")
      : siteT("dark");
  
    // Sync language with iframe
    frame.contentWindow?.postMessage({
      type:"site-language",
      lang:siteLang
    },"*");
  }
  function showView(view){
    currentView=view;
    document.body.classList.toggle("is-home",view==="home");
    // Explicitly hide the admin shortcut outside the homepage.
    $("adminShortcut").hidden = view !== "home";
    homeView.hidden=view!=="home";
    placeholderView.hidden=view!=="season";
    if(rulesView) rulesView.hidden=view!=="rules";
    toolView.hidden=view!=="team";
    if(view==="season"){
      $("placeholderIcon").textContent="🏆";
      $("placeholderTitle").textContent=siteT("seasonTitle");
    }
    if(view==="team" && !frame.dataset.loaded){
      frame.src="./team-draft.html?lang="+siteLang;
      frame.dataset.loaded="true";
    }
    document.querySelectorAll("[data-view]").forEach(btn=>{
      btn.classList.toggle("active",btn.dataset.view===view);
    });
    window.scrollTo({top:0,behavior:"smooth"});
  }
  $("themeButton").addEventListener("click",()=>setTheme(document.body.dataset.theme==="dark"?"light":"dark"));
  $("languageButton").addEventListener("click",()=>{
    const menu=$("languageMenu");
    menu.hidden=!menu.hidden;
    $("languageButton").setAttribute("aria-expanded",String(!menu.hidden));
  });
  document.querySelectorAll(".language-option").forEach(btn=>btn.addEventListener("click",()=>{
    setLanguage(btn.dataset.lang);
    $("languageMenu").hidden=true;
    $("languageButton").setAttribute("aria-expanded","false");
  }));
  document.addEventListener("click",ev=>{
    if(!ev.target.closest(".language-wrap")){
      $("languageMenu").hidden=true;
      $("languageButton").setAttribute("aria-expanded","false");
    }
  });
  document.querySelectorAll("[data-view]").forEach(btn=>btn.addEventListener("click",()=>showView(btn.dataset.view)));
  $("adminShortcut").addEventListener("click",()=>alert(siteLang==="vi"?"Chức năng đăng nhập admin sẽ được phát triển ở bước tiếp theo.":"Admin login will be developed in a future update."));
  frame.addEventListener("load",()=>{
    frame.contentWindow.postMessage({type:"site-language",lang:siteLang},"*");
    frame.contentWindow.postMessage({type:"site-theme",theme:document.body.dataset.theme},"*");
  });
  window.addEventListener("message",ev=>{
    if(ev.data?.type==="team-height" && Number.isFinite(ev.data.height)){
      frame.style.height=Math.max(850,Math.ceil(ev.data.height))+"px";
    }
  });
  $("year").textContent=new Date().getFullYear();
  setLanguage(storedLang);
  setTheme(storedTheme);
  showView("home");
})();
