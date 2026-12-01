(() => {
    const $=id=>document.getElementById(id), authLoading=$('authLoading'), loginPanel=$('loginPanel'), dashboard=$('dashboard'), editor=$('rulesEditor');
   
    function showDashboard(){
      authLoading.hidden=true;
      loginPanel.hidden=true;
      dashboard.hidden=false;
      loadEditor();
    }
    function showLogin(message=''){
      authLoading.hidden=true;
      loginPanel.hidden=false;
      dashboard.hidden=true;
      if(message)$('loginMessage').textContent=message;
    }
    async function loadEditor(){
      try{
        let html=await window.TFC.loadRules();
        if(!html){
          const response=await fetch('../index.html');
          const source=await response.text();
          const doc=new DOMParser().parseFromString(source,'text/html');
          html=doc.querySelector('.rules-content')?.innerHTML||'<h2>Luật thi đấu</h2><p>Hãy nhập nội dung luật tại đây.</p>';
        }
        $('rulesEditor').innerHTML=window.DOMPurify?DOMPurify.sanitize(html):html;
        $('saveState').textContent='Đã tải nội dung';
      }catch(e){
        $('saveMessage').textContent='Không tải được luật: '+e.message;
      }
    }
   
    $('loginForm').addEventListener('submit',async ev=>{
      ev.preventDefault();
      const btn=$('loginButton'),msg=$('loginMessage');
      btn.disabled=true;btn.textContent='Đang đăng nhập...';msg.textContent='';
      try{
        await TFC.signIn($('username').value,$('password').value);
        showDashboard();
      }catch(e){
        msg.textContent=e.message||'Đăng nhập thất bại.';
      }finally{
        btn.disabled=false;btn.textContent='Đăng nhập';
      }
    });
    $('logoutButton').addEventListener('click',async()=>{
      await TFC.signOut();
      showLogin();
    });
    document.querySelectorAll('.admin-tab').forEach(btn=>btn.addEventListener('click',()=>{
      document.querySelectorAll('.admin-tab').forEach(x=>x.classList.toggle('active',x===btn));
      $('rulesPanel').hidden=btn.dataset.panel!=='rulesPanel';
      $('overviewPanel').hidden=btn.dataset.panel!=='overviewPanel';
    }));
    document.querySelectorAll('[data-cmd]').forEach(btn=>btn.addEventListener('click',()=>{
      editor.focus();document.execCommand(btn.dataset.cmd,false,null);
    }));
    document.querySelectorAll('[data-block]').forEach(btn=>btn.addEventListener('click',()=>{
      editor.focus();document.execCommand('formatBlock',false,btn.dataset.block);
    }));
    $('saveRulesButton').addEventListener('click',async()=>{
      const btn=$('saveRulesButton'),msg=$('saveMessage');
      btn.disabled=true;btn.textContent='Đang lưu...';msg.textContent='';
      try{
        await TFC.saveRules(window.DOMPurify?DOMPurify.sanitize(editor.innerHTML):editor.innerHTML);
        $('saveState').textContent='Đã lưu thành công';
        msg.style.color='var(--accent)';
        msg.textContent='Đã cập nhật luật thi đấu trên database.';
      }catch(e){
        msg.style.color='#ff9d9d';
        msg.textContent='Lưu thất bại: '+e.message;
      }finally{
        btn.disabled=false;btn.textContent='Lưu thay đổi';
      }
    });
   
    (async()=>{
      if(!TFC.configured){
        showLogin('Website chưa được kết nối Supabase. Hãy hoàn tất phần cấu hình database.');
        return;
      }
      try{
        if(await TFC.isAdmin())showDashboard();
        else showLogin();
      }catch(e){
        console.error('Could not verify admin session.',e);
        showLogin('Không thể xác minh phiên đăng nhập. Vui lòng thử đăng nhập lại.');
      }
    })();
   })();
   