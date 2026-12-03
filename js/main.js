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
  function setLanguage(lang){applySiteLanguage(lang);localStorage.setItem("tfc-language",siteLang);$("languageFlag").src=siteLang==="vi"?"./images/homepage/vietnam.png":"./images/homepage/uk.png";$("languageCode").textContent=siteLang==="vi"?"VIE":"ENG";$("themeLabel").textContent=document.body.dataset.theme==="dark"?siteT("light"):siteT("dark");frame.contentWindow?.postMessage({type:"site-language",lang:siteLang},"*");window.TFCSeasonView?.setLanguage(siteLang);updateAdminShortcut();if(currentView==="rules")loadPublishedRules();}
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
  let rulesRequest = 0;
  async function loadPublishedRules(){
    const token=++rulesRequest, lang=siteLang;
    const article=document.querySelector(".rules-content"), toc=document.querySelector(".rules-index");
    if(!article||!toc)return;
    const note=$("rulesTranslationNotice");
    let text=null, html=null, actual=lang, missing=false, fallback=false;
    try{
      const row=await TFC.loadRulesDocument();
      if(row){
        if(row.content_markdown!=null){const selected=TFCContent.read(row,"content_markdown",lang);text=selected.text;actual=selected.language;missing=selected.missing;}
        else{html=row.content_html||"";actual="vi";missing=lang==="en";}
      }else fallback=true;
    }catch(e){fallback=true;console.warn("Could not read rules",e);}
    try{
      if(fallback){const r=await fetch(lang==="en"?"./rule.en.md":"./rule.md");if(!r.ok)throw new Error("Bundled rules unavailable");text=await r.text();}
      if(token!==rulesRequest)return;
      if(!window.marked?.parse||!window.DOMPurify)throw new Error("Markdown renderer unavailable");
      article.innerHTML=DOMPurify.sanitize(text!==null?marked.parse(text):html||"");
      article.lang=actual;
      toc.replaceChildren();
      const heading=document.createElement("span");heading.className="rules-index-title";heading.textContent=lang==="en"?"CONTENTS":"NỘI DUNG";toc.append(heading);
      const headings=[...article.querySelectorAll("h2")].filter(h=>/^\d+[.)]\s*/.test(h.textContent));
      headings.forEach((h,i)=>{
        h.id=`rule-section-${i+1}`;h.classList.add("rule-index-target");
        const a=document.createElement("a"),label=document.createElement("span");a.href="#"+h.id;
        label.textContent=h.textContent.replace(/^\d+[.)]\s*/,"");a.append(String(i+1).padStart(2,"0")+" ",label);toc.append(a);
      });
      $("ruleChapterCount").textContent=lang==="en"?`📋 ${headings.length} chapters`:`📋 ${headings.length} chương`;
      note.hidden=!(missing||fallback);note.textContent=missing?(lang==="en"?"Translation pending. Showing the current original rules.":"Bản dịch đang chờ. Hiển thị luật gốc mới nhất."):(lang==="en"?"Showing the bundled rules; the database version could not be loaded or has not been saved.":"Đang hiển thị luật dự phòng; chưa tải được hoặc chưa lưu bản database.");
    }catch(e){if(token!==rulesRequest)return;article.textContent=lang==="en"?"Could not load the rules.":"Không tải được luật thi đấu.";note.hidden=true;}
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
