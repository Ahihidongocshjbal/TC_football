window.SITE_I18N = {
  vi: {
    adminLogin:"Đăng nhập admin",bannerKicker:"THE GAME STARTS HERE",bannerTitle:"TRUECHIP FOOTBALL CHAMPIONSHIP",
    bannerSubtitle:"Work Hard. Shoot Hard. Win Big.",season:"Mùa giải",seasonSub:"Thông tin mùa giải",
    rules:"Luật thi đấu",rulesSub:"Thể lệ & quy định",teamTab:"Chia team & bảng đấu",
    teamSub:"Randomize fairly. Play together.",welcomeEyebrow:"WELCOME TO THE CHAMPIONSHIP",
    welcomeTitle:"Những huyền thoại sân cỏ. Những cuộc đối đầu nảy lửa. Và một chiếc cúp đang chờ chủ nhân.",
    welcomeText:"Nơi các cao nhân Truechip hội tụ, kỹ năng có thể bất ổn nhưng tinh thần ăn thua thì bất diệt. Tất cả cùng chiến đấu vì danh dự, vinh quang và chiếc cúp vô địch chưa từng tồn tại — cùng phần thưởng tiền tỷ… nhưng được thanh toán bằng những tràng pháo tay và vài chiếc huy chương đã qua sử dụng nhiều mùa!",
    backHome:"Về trang chủ",comingSoonEyebrow:"COMING SOON",
    comingSoonText:"Khu vực này sẽ được phát triển ở bước tiếp theo.",
    toolActive:"MATCHDAY TOOLKIT",footerTagline:"Work Hard. Shoot Hard. Win Big.",
    seasonTitle:"Mùa giải",rulesTitle:"Luật thi đấu",light:"Light",dark:"Dark"
  },
  en: {
    adminLogin:"Admin login",bannerKicker:"THE GAME STARTS HERE",bannerTitle:"TRUECHIP FOOTBALL CHAMPIONSHIP",
    bannerSubtitle:"Work Hard. Shoot Hard. Win Big.",season:"Season",seasonSub:"Season information",
    rules:"Competition rules",rulesSub:"Rules & regulations",teamTab:"Team & fixture draft",
    teamSub:"Randomize fairly. Play together.",welcomeEyebrow:"WELCOME TO THE CHAMPIONSHIP",
    welcomeTitle:"One season. One goal. One champion.",
    welcomeText:"Where teamwork, competition, and the passion for football come together.",
    backHome:"Back to homepage",comingSoonEyebrow:"COMING SOON",
    comingSoonText:"This section will be developed in a future update.",
    toolActive:"MATCHDAY TOOLKIT",footerTagline:"Work Hard. Shoot Hard. Win Big.",
    seasonTitle:"Season",rulesTitle:"Competition rules",light:"Light",dark:"Dark"
  }
};
window.siteLang = "vi";
window.siteT = function(key){return (window.SITE_I18N[window.siteLang]||window.SITE_I18N.vi)[key]||key};
window.applySiteLanguage = function(lang){
  window.siteLang = lang === "en" ? "en" : "vi";
  document.documentElement.lang = window.siteLang;
  document.querySelectorAll("[data-i18n]").forEach(el=>{el.textContent=siteT(el.dataset.i18n)});
  document.getElementById("languageFlag").textContent=window.siteLang==="vi"?"🇻🇳":"🇬🇧";
  document.getElementById("languageCode").textContent=window.siteLang==="vi"?"VIE":"ENG";
  document.querySelectorAll(".language-option").forEach(el=>el.classList.toggle("selected",el.dataset.lang===window.siteLang));
  const frame=document.getElementById("teamFrame");
  if(frame && frame.contentWindow)frame.contentWindow.postMessage({type:"site-language",lang:window.siteLang},"*");
};
