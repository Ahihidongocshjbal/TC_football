/* The source text stays in the existing DB field. Translations are valid only
   for the exact source they were generated from. No viewer-side AI calls. */
(function(root) {
  const lang = () => { try { return localStorage.getItem('tfc-language') === 'en' ? 'en' : 'vi'; } catch { return 'vi'; } };
  const other = l => l === 'en' ? 'vi' : 'en';
  const entry = (row, field) => {
    const value = row?.translations?.[field];
    return value && value.source === String(row?.[field] ?? '') && ['vi','en'].includes(value.source_lang) ? value : null;
  };
  const read = (row, field, locale = lang()) => {
    const source = String(row?.[field] ?? '');
    const e = entry(row, field);
    if (!source || locale === (e?.source_lang || 'vi')) return { text:source, language: e?.source_lang || 'vi', missing:false };
    if (e?.status === 'ready' && typeof e.translated === 'string' && e.translated.trim()) return {text:e.translated, language:locale, missing:false};
    return {text:source, language:e?.source_lang || 'vi', missing:true};
  };
  const fixed = (value, locale=lang()) => {
    const str = String(value ?? '');
    if (locale !== 'en') return str;
    const exact = {'Vòng tròn 2 lượt':'Double round-robin','Chia bảng đá knock-out':'Group stage + knockout','Đi':'First leg','Về':'Return leg','Lượt đi':'First leg','Lượt về':'Return leg','Vòng bảng':'Group stage','Bán kết':'Semifinal','Tranh hạng 3':'Third-place playoff','Chung kết':'Final','Thủ môn':'Goalkeeper','Cầu thủ':'Player','Chưa xác định':'TBD','Biết đá':'Skilled','Quà tặng cs':'Beginner','Đang diễn ra':'Ongoing','Đã hoàn thành':'Completed','Đã hủy':'Cancelled'};
    if (Object.hasOwn(exact,str)) return exact[str];
    return str.replace(/^Mùa\s+(\d+)$/i,'Season $1').replace(/^Trận\s+(\d+)$/i,'Match $1')
      .replace(/^(Lượt đi|Lượt về|Vòng bảng)(?=\s*[·\-])/g,m=>exact[m])
      .replace(/(^|[·\-]\s*)Bảng\s+([AB])(?=$|\s*[·\-])/g,'$1Group $2')
      .replace(/(^|[·\-]\s*)Vòng\s+(\d+)/g,'$1Round $2')
      .replace(/^Nhất bảng ([AB])$/,'Group $1 winner').replace(/^Nhì bảng ([AB])$/,'Group $1 runner-up')
      .replace(/^Thắng bán kết (\d+)$/,'Semifinal $1 winner').replace(/^Thua bán kết (\d+)$/,'Semifinal $1 loser');
  };
  const title = (row, locale=lang()) => {
    const raw = String(row?.title || `Mùa ${row?.season_number || ''}`);
    if (/^(Mùa|Season)\s+\d+$/i.test(raw)) return (locale==='en'?'Season ':'Mùa ') + raw.match(/\d+$/)[0];
    return read(row,'title',locale).text || raw;
  };
  root.TFCContent = {lang,other,entry,read,fixed,title};
})(window);
