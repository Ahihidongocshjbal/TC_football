(() => {
  const $ = id => document.getElementById(id);
  const homeView=$("homeView"), placeholderView=$("placeholderView"), seasonView=$("seasonView"), rulesView=$("rulesView"), toolView=$("toolView"), teamGateView=$("teamGateView");
  const frame=$("teamFrame"), adminShortcut=$("adminShortcut"), adminLogout=$("adminLogout");
  let currentView="home";
  let currentUserIsAdmin=false;
  let adminStatusResolved=false;
  let adminCheckInFlight=null;

  const storedLang=localStorage.getItem("tfc-language")||"vi", storedTheme=localStorage.getItem("tfc-theme")||"dark";

  function updateAdminShortcut(){
    if(!adminShortcut)return;
    const label=currentUserIsAdmin
      ? (siteLang==="vi" ? "Chỉnh sửa" : "Edit page")
      : siteT("adminLogin");
    adminShortcut.textContent=label;
    adminShortcut.setAttribute("aria-label",label);
    adminShortcut.title=currentUserIsAdmin
      ? (siteLang==="vi" ? "Mở trang quản trị" : "Open admin dashboard")
      : label;
    adminShortcut.classList.toggle("admin-edit-mode",currentUserIsAdmin);
    adminShortcut.hidden=currentView!=="home" || !adminStatusResolved;
    if(adminLogout){
      adminLogout.textContent=siteLang==="vi"?"Đăng xuất":"Log out";
      adminLogout.setAttribute("aria-label",adminLogout.textContent);
      adminLogout.title=adminLogout.textContent;
      adminLogout.hidden=currentView!=="home" || !adminStatusResolved || !currentUserIsAdmin;
    }
  }

  async function refreshAdminStatus(){
    if(adminCheckInFlight)return adminCheckInFlight;
    adminCheckInFlight=(async()=>{
      try{
        currentUserIsAdmin=await TFC.isAdmin();
      }catch(e){
        currentUserIsAdmin=false;
        console.warn("Could not verify admin session.",e);
      }finally{
        adminStatusResolved=true;
        updateAdminShortcut();
        adminCheckInFlight=null;
      }
    })();
    return adminCheckInFlight;
  }

  function setTheme(theme){const value=theme==="light"?"light":"dark";document.body.dataset.theme=value;$("themeIcon").textContent=value==="dark"?"☀️":"🌙";$("themeLabel").textContent=value==="dark"?siteT("light"):siteT("dark");localStorage.setItem("tfc-theme",value);frame.contentWindow?.postMessage({type:"site-theme",theme:value},"*");}
  function setLanguage(lang){applySiteLanguage(lang);localStorage.setItem("tfc-language",siteLang);$("languageFlag").src=siteLang==="vi"?"./images/homepage/vietnam.png":"./images/homepage/uk.png";$("languageCode").textContent=siteLang==="vi"?"VIE":"ENG";$("themeLabel").textContent=document.body.dataset.theme==="dark"?siteT("light"):siteT("dark");frame.contentWindow?.postMessage({type:"site-language",lang:siteLang},"*");window.TFCSeasonView?.setLanguage(siteLang);updateAdminShortcut();}
  function hideViews(){[homeView,placeholderView,seasonView,rulesView,toolView,teamGateView].forEach(v=>{if(v)v.hidden=true;});window.TFCSeasonView?.hide();}
  async function showView(view, seasonId=null){
    if(view==="team"){
      let admin=false;try{admin=await TFC.isAdmin();}catch(e){}
      if(!admin){view="teamGate";}
    }
    currentView=view;document.body.classList.toggle("is-home",view==="home");hideViews();updateAdminShortcut();
    window.TFCSeasonView?.setHomeVisible(view==="home");
    if(view==="home")homeView.hidden=false;
    if(view==="season"){seasonView.hidden=false;if(seasonId)window.TFCSeasonView?.openSeason(seasonId);else window.TFCSeasonView?.show();}
    if(view==="rules"){rulesView.hidden=false;loadPublishedRules();}
    if(view==="team"){toolView.hidden=false;if(!frame.dataset.loaded){frame.src="./team-draft.html?lang="+siteLang;frame.dataset.loaded="true";}}
    if(view==="teamGate")teamGateView.hidden=false;
    document.querySelectorAll("[data-view]").forEach(btn=>btn.classList.toggle("active",btn.dataset.view===view));window.scrollTo({top:0,behavior:"smooth"});
  }
  function normalizeRuleHeading(text){
    return String(text||"")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g,"")
      .replace(/[đĐ]/g,"d")
      .toLowerCase()
      .replace(/\s+/g," ")
      .trim();
  }

  function attachRuleSectionAnchors(article){
    if(!article)return;
    const headings=Array.from(article.querySelectorAll("h2"));
    const chapters=[
      {id:"rule-time", keyword:"thoi gian thi dau"},
      {id:"rule-start", keyword:"bat dau va tiep tuc tran dau"},
      {id:"rule-keeper", keyword:"thu mon"}
    ];

    chapters.forEach((chapter,index)=>{
      // Prefer the numbered Markdown heading (e.g. "1. THỜI GIAN THI ĐẤU").
      let target=headings.find(heading=>{
        const text=normalizeRuleHeading(heading.textContent);
        return text.includes(chapter.keyword) &&
          (new RegExp("^"+(index+1)+"[.)]?\\s*").test(text) || index===2);
      });

      // Fallback: find the matching heading even if the admin changed/removed
      // the chapter number while keeping the chapter wording.
      if(!target){
        target=headings.find(heading=>normalizeRuleHeading(heading.textContent).includes(chapter.keyword));
      }

      if(target){
        target.id=chapter.id;
        target.classList.add("rule-index-target");
      }
    });
  }

  async function loadPublishedRules(){
    try{
      const html=await TFC.loadRules();
      if(html){
        const article=document.querySelector(".rules-content");
        if(article){
          article.innerHTML=window.DOMPurify?DOMPurify.sanitize(html):html;
          attachRuleSectionAnchors(article);
        }
      }
    }catch(e){
      console.warn("Using bundled rules because database could not be reached.",e);
    }
  }
  $("themeButton").addEventListener("click",()=>setTheme(document.body.dataset.theme==="dark"?"light":"dark"));
  $("languageButton").addEventListener("click",()=>{const menu=$("languageMenu");menu.hidden=!menu.hidden;$("languageButton").setAttribute("aria-expanded",String(!menu.hidden));});
  document.querySelectorAll(".language-option").forEach(btn=>btn.addEventListener("click",()=>{setLanguage(btn.dataset.lang);$("languageMenu").hidden=true;$("languageButton").setAttribute("aria-expanded","false");}));
  document.addEventListener("click",ev=>{if(!ev.target.closest(".language-wrap")){$("languageMenu").hidden=true;$("languageButton").setAttribute("aria-expanded","false");}});
  document.querySelectorAll("[data-view]").forEach(btn=>btn.addEventListener("click",()=>showView(btn.dataset.view)));
  $("ongoingSeasonFloat")?.addEventListener("click",event=>{
    const button=event.target.closest("[data-open-season]");
    if(!button)return;
    showView("season",button.dataset.openSeason);
  });
  document.querySelector(".rules-index")?.addEventListener("click",event=>{
    const link=event.target.closest('a[href^="#rule-"]');
    if(!link)return;
    const target=document.getElementById(link.getAttribute("href").slice(1));
    if(!target)return;
    event.preventDefault();
    target.scrollIntoView({behavior:"smooth",block:"start"});
    if(history.replaceState)history.replaceState(null,"",link.getAttribute("href"));
  });
  adminShortcut.addEventListener("click",()=>{
    window.location.href=currentUserIsAdmin?"./admin/?mode=edit":"./admin/";
  });
  if(adminLogout){
    adminLogout.addEventListener("click",async()=>{
      adminLogout.disabled=true;
      const originalLabel=adminLogout.textContent;
      adminLogout.textContent=siteLang==="vi"?"Đang đăng xuất...":"Signing out...";
      try{
        await TFC.signOut();
        currentUserIsAdmin=false;
        adminStatusResolved=true;
        updateAdminShortcut();
      }catch(e){
        console.error("Admin sign-out failed.",e);
        alert(siteLang==="vi"?"Đăng xuất chưa thành công. Vui lòng thử lại.":"Sign out failed. Please try again.");
        await refreshAdminStatus();
      }finally{
        adminLogout.disabled=false;
        if(adminLogout.hidden===false)adminLogout.textContent=originalLabel;
      }
    });
  }
  window.addEventListener("focus",refreshAdminStatus);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)refreshAdminStatus();});
  frame.addEventListener("load",()=>{frame.contentWindow.postMessage({type:"site-language",lang:siteLang},"*");frame.contentWindow.postMessage({type:"site-theme",theme:document.body.dataset.theme},"*");});
  window.addEventListener("message",ev=>{if(ev.data?.type==="team-height"&&Number.isFinite(ev.data.height))frame.style.height=Math.max(850,Math.ceil(ev.data.height))+"px";});
  $("year").textContent=new Date().getFullYear();
  setLanguage(storedLang);
  setTheme(storedTheme);
  showView("home");
  refreshAdminStatus();
})();
