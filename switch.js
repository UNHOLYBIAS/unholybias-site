/* Small app menu shown at the top of every page. */
(function(){
  if(window.__switch)return;window.__switch=1;
  var apps=[['/','Japanese'],['/journal/','Journal'],['/fitness/','Fitness'],['/reset/','Reset']];
  var path=location.pathname.replace(/index\.html$/,'');
  var cur=apps.filter(function(a){return a[0]===path})[0]||apps[0];
  var css=document.createElement('style');
  css.textContent='body{padding-top:calc(44px + env(safe-area-inset-top))!important}'
    +'#sw{position:fixed;top:calc(6px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:19;font:600 14px/1.2 system-ui,sans-serif;text-align:center}'
    +'html:has(.gate) #sw{z-index:55}'
    +'#sw button{all:unset;cursor:pointer;display:block;background:#16181d;color:#fff;border:1px solid #555;border-radius:99px;padding:7px 16px;white-space:nowrap}'
    +'#sw ul{list-style:none;margin:6px 0 0;padding:6px;background:#16181d;border:1px solid #555;border-radius:14px;min-width:170px;box-shadow:0 10px 30px #000a}'
    +'#sw ul[hidden]{display:none}'
    +'#sw a{display:block;padding:11px 14px;border-radius:9px;color:#fff;text-decoration:none;text-align:left}'
    +'#sw a:hover,#sw a:focus-visible{background:#2a2d34}#sw a[aria-current]{background:#fff;color:#111}'
    +'#sw button:focus-visible{outline:2px solid #fff}';
  document.head.appendChild(css);
  var box=document.createElement('div');box.id='sw';
  box.innerHTML='<button type="button" aria-expanded="false" aria-controls="swl">'+cur[1]+' ▾</button><ul id="swl" hidden>'
    +apps.map(function(a){return '<li><a href="'+a[0]+'"'+(a===cur?' aria-current="page"':'')+'>'+a[1]+'</a></li>'}).join('')+'</ul>';
  document.documentElement.appendChild(box);
  var btn=box.querySelector('button'),list=box.querySelector('ul');
  function open(v){list.hidden=!v;btn.setAttribute('aria-expanded',v)}
  btn.addEventListener('click',function(){open(list.hidden)});
  document.addEventListener('click',function(e){if(!box.contains(e.target))open(false)});
  document.addEventListener('keydown',function(e){if(e.key==='Escape')open(false)});
})();
