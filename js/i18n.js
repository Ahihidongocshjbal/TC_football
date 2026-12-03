window.SITE_I18N = {
  vi: {
    gateTitle:"Vui lòng đăng nhập admin",gateText:"Chức năng chia team & bảng đấu chỉ dành cho quản trị viên.",gateLogin:"ĐĂNG NHẬP ADMIN",rulesIntro:"Điều lệ và những quy định áp dụng trong các trận đấu của giải.",adminLogin:"Đăng nhập admin",bannerKicker:"THE GAME STARTS HERE",bannerTitle:"TRUECHIP FOOTBALL CHAMPIONSHIP",
    season:"Mùa giải",seasonSub:"Thông tin mùa giải",
    rules:"Luật thi đấu",rulesSub:"Thể lệ & quy định",teamTab:"Chia team & bảng đấu",
    teamSub:"Randomize fairly. Play together.",overall:"Hồ sơ cầu thủ",overallSub:"Thống kê, danh hiệu & thành tích từng cầu thủ",playerSearch:"Tìm cầu thủ...",welcomeEyebrow:"WELCOME TO THE CHAMPIONSHIP",
    welcomeTitle:"Những huyền thoại sân cỏ. Những cuộc đối đầu nảy lửa. Và một chiếc cúp đang chờ chủ nhân.",
    welcomeText:"Nơi các cao nhân Truechip hội tụ, kỹ năng có thể bất ổn nhưng tinh thần ăn thua thì bất diệt. Tất cả cùng chiến đấu vì danh dự, vinh quang và chiếc cúp vô địch chưa từng tồn tại — cùng phần thưởng tiền tỷ… nhưng được thanh toán bằng những tràng pháo tay và vài chiếc huy chương đã qua sử dụng nhiều mùa!",
    backHome:"Về trang chủ",comingSoonEyebrow:"COMING SOON",
    comingSoonText:"Khu vực này sẽ được phát triển ở bước tiếp theo.",
    toolActive:"MATCHDAY TOOLKIT",
    seasonTitle:"Mùa giải",rulesTitle:"Luật thi đấu",light:"Light",dark:"Dark"
  },
  en: {
    gateTitle:"Admin login required",gateText:"Team and fixture drafting is available to administrators only.",gateLogin:"ADMIN LOGIN",rulesIntro:"Rules and regulations governing tournament matches.",adminLogin:"Admin login",bannerKicker:"THE GAME STARTS HERE",bannerTitle:"TRUECHIP FOOTBALL CHAMPIONSHIP",
    season:"Season",seasonSub:"Season information",
    rules:"Competition rules",rulesSub:"Rules & regulations",teamTab:"Team & fixture draft",
    teamSub:"Randomize fairly. Play together.",overall:"Player Profiles",overallSub:"Player stats, awards & achievements",playerSearch:"Search players...",welcomeEyebrow:"WELCOME TO THE CHAMPIONSHIP",
    welcomeTitle:"Pitch legends. Fierce showdowns. And a trophy waiting for its champion.",
    welcomeText:"Where Truechip football masters gather: skills may be unpredictable, but the competitive spirit never dies. Everyone fights for honour, glory and a championship trophy that has never existed — with a billion-dong prize paid in applause and a few medals reused over several seasons!",
    backHome:"Back to homepage",comingSoonEyebrow:"COMING SOON",
    comingSoonText:"This section will be developed in a future update.",
    toolActive:"MATCHDAY TOOLKIT",
    seasonTitle:"Season",rulesTitle:"Competition rules",light:"Light",dark:"Dark"
  }
};
window.siteLang = "vi";
window.siteT = function(key){return (window.SITE_I18N[window.siteLang]||window.SITE_I18N.vi)[key]||key};
window.applySiteLanguage = function(lang){
  window.siteLang = lang === "en" ? "en" : "vi";
  document.documentElement.lang = window.siteLang;
  document.querySelectorAll('[data-i18n="footerTagline"]').forEach(el=>el.remove());
  document.querySelectorAll("[data-i18n]").forEach(el=>{el.textContent=siteT(el.dataset.i18n)});
  document.querySelectorAll("[data-i18n-placeholder]").forEach(el=>{el.placeholder=siteT(el.dataset.i18nPlaceholder)});
  document.querySelectorAll("[data-i18n-aria-label]").forEach(el=>{el.setAttribute("aria-label",siteT(el.dataset.i18nAriaLabel))});
  
  document.getElementById("languageCode").textContent=window.siteLang==="vi"?"VIE":"ENG";
  document.querySelectorAll(".language-option").forEach(el=>el.classList.toggle("selected",el.dataset.lang===window.siteLang));
  const frame=document.getElementById("teamFrame");
  if(frame && frame.contentWindow)frame.contentWindow.postMessage({type:"site-language",lang:window.siteLang},"*");
};
