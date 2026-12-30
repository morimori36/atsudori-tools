import {TRAINING_STORAGE_KEY} from '../src/storage/training-settings';
import {mountApp} from '../src/ui/app';
import {prototypeFixture} from './helpers/prototype';
import {CATALOG_STORAGE_KEY,STORAGE_KEY} from '../src/storage/local';
import '../src/ui/styles.css';
import '../src/ui/event-planner.css';
import '../src/ui/form-patterns.css';
import '../src/ui/lineup.css';
import '../src/ui/economy.css';

const blank=new URLSearchParams(location.search).has('blank');
const key=blank?'rehearsal.import.v1.':'rehearsal.v1.';
const storage={
  getItem:(id:string)=>localStorage.getItem(key+id),
  setItem:(id:string,value:string)=>localStorage.setItem(key+id,value)
};
function seed(){
  const {master,collection}=prototypeFixture();
  storage.setItem(CATALOG_STORAGE_KEY,JSON.stringify(master));
  storage.setItem(STORAGE_KEY,JSON.stringify(collection));
}
const label=document.querySelector('aside')!;
try{
  if(!blank&&storage.getItem(CATALOG_STORAGE_KEY)===null&&storage.getItem(STORAGE_KEY)===null)seed();
  if(blank)label.innerHTML='試用版　JSON取込用・専用保存領域　<a href="?demo#rating">架空データに戻る</a>';
  else label.querySelector('button')!.onclick=()=>{
    if(confirm('試用版のマスタ・所持・試算条件を架空の初期値に戻しますか？')){
      localStorage.removeItem(key+TRAINING_STORAGE_KEY);seed();location.reload();
    }
  };
  document.addEventListener('click',e=>{
    if((e.target as Element).closest('a[href="./THIRD_PARTY_NOTICES.txt"]')){
      e.preventDefault();
      const rights=document.querySelector<HTMLDetailsElement>('#rights')!;
      rights.open=true;
      rights.scrollIntoView();
    }
  });
  mountApp(document.getElementById('app')!,storage);
}catch{
  label.textContent='ブラウザの保存機能を有効にしてから、もう一度開いてください。';
}
