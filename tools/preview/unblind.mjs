// Supply the private key followed by completed score sheets, only after all reviews.
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
export function unblind(key,sheets){
  assert(sheets.length>0,'需要至少一份独立评审文件');
  assert.equal(key.pairs.length,4);
  const codes=new Set();
  const totals=key.pairs.map(p=>({id:p.id,item:p.title,reviews:[]}));
  for (const sheet of sheets){
    assert.equal(sheet.session,key.session,'评分不属于这组画面');
    assert(typeof sheet.code==='string'&&sheet.code.trim()&&!codes.has(sheet.code.trim()),'缺少或重复的评审代号');
    codes.add(sheet.code.trim());
    assert.equal(sheet.scores.length,4);
    for(const [i,p] of key.pairs.entries()){
      const score=sheet.scores.find(s=>s.id===p.id);
      assert(score,'缺少评审项 '+p.id);
      const item={code:sheet.code.trim()};
      assert.deepEqual([p.left,p.right].sort(),['auto','reference']);
      for (const side of ['left','right']){
        const cell=score[side];
        assert([0,1,2,null].includes(cell?.value));
        assert(typeof cell.reason==='string' && cell.reason.trim() && typeof cell.at==='string' && cell.at.trim());
        item[p[side]]={value:cell.value,reason:cell.reason,at:cell.at};
      }
      const a=item.auto.value,b=item.reference.value;
      item.difference=(a==null||b==null)?null:a-b;
      item.bothAbsent=a===0&&b===0;
      totals[i].reviews.push(item);
    }
  }
  for(const item of totals){
    const delta=item.reviews.map(r=>r.difference).filter(d=>d!==null);
    item.measuredPairs=delta.length;
    item.meanDifference=delta.length?delta.reduce((a,b)=>a+b)/delta.length:null;
    item.differenceRange=delta.length?[Math.min(...delta),Math.max(...delta)]:null;
    item.disagreement=delta.length>=2?new Set(delta).size>1:null;
  }
  return {session:key.session,reviewers:codes.size,metric:'自动初稿减手调，未测按 null 记录，不纳入均值',totals};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const [key,...results]=await Promise.all(process.argv.slice(2).map(async p=>JSON.parse(await readFile(p,'utf8'))));
  console.log(JSON.stringify(unblind(key,results),null,2));
}
