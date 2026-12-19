import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Brain, Mic, BookOpen, RotateCcw } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { TASKS, SKILLS, chooseTask, emptyLearner, eraseLearner, isCorrect, learningMetrics, persistLearner, readLearner, recordEvidence, skillEvidence, type Skill, type Task } from "@/lib/adaptiveLearning";
export default function AdaptiveLearning() {
  const {language}=useLanguage();
  const L=(ru:string,en:string,he:string)=>({ru,en,he})[language];
  const navigate=useNavigate();
  const [params]=useSearchParams();
  const requested=params.get("skill");
  const initialSkill=requested && Object.prototype.hasOwnProperty.call(SKILLS,requested) ? requested as Skill : undefined;
  const [learner,setLearner]=useState(readLearner);
  const [voice,setVoice]=useState<SpeechSynthesisVoice>();
  const [heard,setHeard]=useState(false);
  const [playing,setPlaying]=useState(false);
  const [audioError,setAudioError]=useState(false);
  useEffect(()=>{
    if(!("speechSynthesis" in window))return;
    const refresh=()=>setVoice(window.speechSynthesis.getVoices().find(v=>/^he(?:-|$)|^iw(?:-|$)/i.test(v.lang)&&v.localService));
    refresh(); window.speechSynthesis.addEventListener("voiceschanged",refresh);
    return ()=>window.speechSynthesis.removeEventListener("voiceschanged",refresh);
  },[]);
  const [skill,setSkill]=useState<Skill|undefined>(initialSkill);
  const [task,setTask]=useState<Task|undefined>(()=>chooseTask(readLearner(),Date.now(),undefined,initialSkill,false));
  useEffect(()=>{if(skill==="listening"&&voice&&!task){const available=chooseTask(learner,Date.now(),undefined,skill,true);if(available)setTask(available);}},[skill,voice,task,learner]);
  const [answer,setAnswer]=useState("");
  useEffect(()=>{setHeard(false);setPlaying(false);setAudioError(false);return()=>{if(task?.audioText&&"speechSynthesis" in window)window.speechSynthesis.cancel();};},[task?.id]);
  const playAudio=()=>{
    if(!task?.audioText||!voice||playing)return;
    const u=new SpeechSynthesisUtterance(task.audioText);u.voice=voice;u.lang=voice.lang;u.rate=0.9;
    setPlaying(true);setAudioError(false);u.onend=()=>{setPlaying(false);setHeard(true);};u.onerror=()=>{setPlaying(false);setAudioError(true);};
    window.speechSynthesis.speak(u);
  };
  const [result,setResult]=useState<boolean|null>(null);
  const [saved,setSaved]=useState(true);
  const [reset,setReset]=useState(false);
  const [clock,setClock]=useState(Date.now());
  useEffect(()=>{const id=window.setInterval(()=>setClock(Date.now()),60000);return()=>window.clearInterval(id);},[]);
  const metrics=learningMetrics(learner);
  const ratio=(n:number,d:number)=>d ? n+"/"+d : L("Нет данных","No evidence","אין נתונים");
  const due=TASKS.filter(t=>learner.items[t.id]&&learner.items[t.id].dueAt<=clock).length;
  const advance=(preferred=skill,exclude=task?.id)=>{
    setTask(chooseTask(learner,Date.now(),exclude,preferred,!!voice));setAnswer("");setResult(null);
  };
  const voicePractice=()=>{
    const target=task?.skill||skill;
    if(!target){navigate("/ai-tutor");return;}
    const label=SKILLS[target][language];
    navigate("/voice-dialogue",{state:{
      level:"beginner",practiceSkill:target,customTitle:L("Ракель","Rachel","רחל")+" · "+label,
      customInstruction:`את רחל, מורה לעברית. נושא התרגול: ${SKILLS[target].he}. נהל שיחה קצרה בסיטואציה יומיומית, בקשי מהלומד לענות באופן עצמאי ולהשתמש במיומנות זו. תני רמז אם צריך, ואז בקשי משפט חדש בהקשר שונה. אל תתני ציון לרמת השפה או להגייה בלי ראיה.`,
      customGreet:`הציגי בקצרה את נושא התרגול ${SKILLS[target].he} ושאלי שאלה אחת פשוטה.`,
    }});
  };
  function check() {
    if(!task||!answer.trim()||result!==null||(task.audioText&&!heard))return;
    const pass=isCorrect(task,answer,language);
    const next=recordEvidence(learner,task,pass);
    setLearner(next);setSaved(persistLearner(next));setResult(pass);
  }
  return <div className="min-h-screen bg-slate-50 px-4 pb-28 pt-6 sm:px-8">
    <div className="mx-auto max-w-5xl">
      <header className="flex items-center gap-3 mb-5">
        <Button variant="ghost" size="icon" onClick={()=>navigate("/")} aria-label={L("На главную","Home","לדף הבית")}><ArrowLeft/></Button>
        <div><p className="text-xs font-semibold text-indigo-700">HebrewMe</p><h1 className="text-2xl font-bold">{L("Мой курс","My course","הקורס שלי")}</h1></div>
      </header>
      <section className="rounded-3xl bg-[#202750] text-white p-6 mb-6">
        <h2 className="text-xl font-bold flex items-center gap-2"><Brain/> {L("Персональная практика","Personal practice","תרגול אישי")}</h2>
        <p className="text-indigo-100 mt-2">{L("Проверяем конкретные навыки и повторяем трудные задания. Это не тест CEFR.","Test specific skills and revisit difficult tasks. This is not a CEFR assessment.","בודקים מיומנויות מסוימות וחוזרים על משימות קשות. זה אינו מבחן CEFR.")}</p>
        <p className="mt-4 text-sm">{L("Заданий пора повторить","Tasks due","משימות לחזרה")}: <strong>{due}</strong></p>
      </section>
      {!saved&&<p role="alert" className="mb-3 text-red-700">{L("Хранилище недоступно: прогресс может не сохраниться.","Storage unavailable: progress may not persist.","האחסון אינו זמין: ייתכן שההתקדמות לא תישמר.")}</p>}
      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-3xl border bg-white p-5">
          <label className="block font-semibold text-sm mb-2" htmlFor="skill-choice">{L("Навык","Skill","מיומנות")}</label>
          <select id="skill-choice" className="w-full rounded-xl border p-3 mb-5" value={skill||""} onChange={e=>{const s=(e.target.value||undefined) as Skill|undefined;setSkill(s);setTask(chooseTask(learner,Date.now(),undefined,s,!!voice));setResult(null);setAnswer("");}}>
            <option value="">{L("Автоматический выбор","Automatic selection","בחירה אוטומטית")}</option>
            {Object.entries(SKILLS).map(([id,name])=><option key={id} value={id}>{name[language]}</option>)}
          </select>
          {task?<><p className="text-xs text-slate-600">{SKILLS[task.skill][language]} · {task.transfer ? L("Новый контекст","Transfer task","הקשר חדש") + " · " : ""}{task.mode==="production"?L("Самостоятельный ответ","Recall","שליפה עצמאית"):L("Узнавание","Recognition","זיהוי")}</p>
            <h2 className="font-bold text-lg mt-3">{task.prompt[language]}</h2>
            {task.audioText?<div className="my-4"><Button type="button" onClick={playAudio} disabled={!voice||playing}>{playing?L("Воспроизведение","Playing","מתנגן"):L("Прослушать","Listen","האזנה")}</Button>{audioError&&<p role="alert" className="text-sm">{L("Не удалось воспроизвести. Ошибка не засчитывается.","Playback failed. This is not scored.","ההשמעה נכשלה. לא יירשם ציון.")}</p>}</div>:<p dir="rtl" lang="he" className="my-4 rounded-xl bg-indigo-50 p-4 text-xl text-center font-hebrew">{task.context}</p>}
            <form onSubmit={e=>{e.preventDefault();check();}}>
              {(task.localizedChoices?.[language]||task.choices)?<div className="grid gap-2">{(task.localizedChoices?.[language]||task.choices||[]).map(choice=><button type="button" key={choice} onClick={()=>setAnswer(choice)} aria-pressed={answer===choice} disabled={result!==null||!!task.audioText&&!heard} className={"border rounded-xl p-3 "+(answer===choice?"bg-indigo-100 border-indigo-600":"bg-white")} lang={task.localizedChoices?language:"he"} dir="auto">{choice}</button>)}</div>:
                <input dir="auto" lang="he" value={answer} onChange={e=>setAnswer(e.target.value)} disabled={result!==null} aria-label={L("Ответ на иврите","Answer in Hebrew","תשובה בעברית")} autoComplete="off" spellCheck={false} className="w-full rounded-xl border p-3 text-lg" placeholder="…"/>}
              {result===null?<div className="flex flex-wrap gap-2 mt-4"><Button type="submit" disabled={!answer.trim()||!!task.audioText&&!heard}>{L("Проверить","Check","בדיקה")}</Button><Button type="button" variant="ghost" onClick={()=>advance()}>{L("Пропустить без оценки","Skip without scoring","דילוג ללא ציון")}</Button></div>:
                <div role="status" className="mt-4 rounded-xl border p-4">
                  <strong>{result?L("Целевая форма верна","Target form matched","הצורה מתאימה"):L("Не совпало с целевой формой","Target form did not match","הצורה לא תואמת")}</strong>
                  <p className="mt-2 font-hebrew" dir="rtl" lang="he">{(task.localizedAnswers?.[language]||task.answers).join(" / ")}</p><p className="text-sm mt-1">{task.explanation[language]}</p>
                  {!result&&<p className="mt-2 text-xs">{L("Другие корректные фразы возможны; оценивается только заданная форма.","Other valid phrases may exist; only the requested form is scored.","ייתכנו ניסוחים נכונים נוספים; נבדקת רק הצורה המבוקשת.")}</p>}
                  <div className="mt-4 flex flex-wrap gap-2"><Button type="button" onClick={()=>advance()}>{L("Следующее задание","Next task","המשימה הבאה")}</Button><Button type="button" variant="outline" onClick={()=>navigate(task.route)}><BookOpen className="w-4 h-4 mr-1"/>{L("Разобрать тему","Review topic","חזרה על הנושא")}</Button></div>
                </div>}
            </form></>:<div><h2 className="font-bold text-lg">{L("На сегодня всё","Nothing due in this selection","אין כרגע משימות לחזרה")}</h2>{skill==="listening"&&!voice&&<p className="mt-2 text-sm">{L("На устройстве нет доступного локального голоса иврита. Оценка не проводится.","No local Hebrew voice is available; listening is not scored.","אין קול עברי מקומי זמין; לא נרשמת הערכה.")}</p>}<p className="mt-2 text-sm">{L("Можно выбрать другой навык или вернуться позже.","Choose another skill or return later.","אפשר לבחור מיומנות אחרת או לחזור מאוחר יותר.")}</p><Button className="mt-4" onClick={()=>{setSkill(undefined);setTask(chooseTask(learner,Date.now(),undefined,undefined,!!voice));setAnswer("");setResult(null);}}>{L("Все навыки","All skills","כל המיומנויות")}</Button></div>}
          <Button className="mt-6 w-full" variant="outline" onClick={voicePractice}><Mic className="w-4 h-4 mr-2"/>{L("Применить в разговоре с Ракель","Practise with Rachel","לתרגל בשיחה עם רחל")}</Button>
        </section>
        <section className="rounded-3xl border bg-white p-5">
          <h2 className="text-lg font-bold mb-3">{L("Доказательства знаний","Learning evidence","עדויות ללמידה")}</h2>
          <div className="mb-4 rounded-xl bg-slate-50 p-3 space-y-2 text-sm">
            <p>{L("Самостоятельные ответы","Recall matches","שליפה עצמאית")}: <strong>{ratio(metrics.production.correct,metrics.production.attempts)}</strong></p>
            <p>{L("Узнавание","Recognition matches","זיהוי")}: <strong>{ratio(metrics.recognition.correct,metrics.recognition.attempts)}</strong></p>
            <p>{L("Лексика: самостоятельный ответ","Vocabulary recall","שליפת אוצר מילים")}: <strong>{ratio(metrics.vocabRecall.correct,metrics.vocabRecall.attempts)}</strong></p>
            <p>{L("Лексика: узнавание значения","Vocabulary recognition","זיהוי אוצר מילים")}: <strong>{ratio(metrics.vocabRecognition.correct,metrics.vocabRecognition.attempts)}</strong></p>
            <p>{L("Новый контекст, первая попытка","Transfer, first attempt","הקשר חדש, ניסיון ראשון")}: <strong>{ratio(metrics.transfer.first,metrics.transfer.firstCount)}</strong></p>
            <p>{L("Проверки через день и позже","Delayed success (≥1 day)","הצלחה אחרי יום לפחות")}: <strong>{ratio(metrics.all.delayed,metrics.all.delayedCount)}</strong></p>
            <p>{L("Повторные несовпадения после ошибки","Repeated misses after a miss","אי התאמות חוזרות")}: <strong>{ratio(metrics.all.recurring,metrics.all.repeatCount)}</strong></p>
            <p>{L("Ошибки распознавания по вашей проверке","Recognition errors you reported","שגיאות זיהוי לפי בדיקתך")}: <strong>{ratio(learner.recognitionReports?.misses||0,learner.recognitionReports?.reviewed||0)}</strong></p>
            <p className="text-xs text-slate-600">{L("Новые показатели считаются с момента обновления. Не являются оценкой уровня или произношения.","New metrics are tracked from this update, not a proficiency or pronunciation rating.","המדדים החדשים נספרים מהעדכון ואינם דירוג רמה או הגייה.")}</p>
          </div><div className="space-y-3">{(Object.keys(SKILLS) as Skill[]).map(id=>{
            const e=skillEvidence(learner,id);
            return <div key={id} className="border-b pb-2"><div className="flex justify-between gap-2"><strong className="text-sm">{SKILLS[id][language]}</strong><span className="text-xs text-slate-500">{id==="listening"&&!voice&&e.tested===0?L("Голос недоступен","Voice unavailable","אין קול זמין"):e.total===0?L("Не проверяется","Not assessed","לא נבדק"):e.tested===0?L("Нет данных","No evidence","אין נתונים"):e.tested+"/"+e.total}</span></div>
              {e.attempts>0&&<p className="text-xs mt-1">{L("Совпадений","Matches","התאמות")}: {e.correct}/{e.attempts} · {L("Успех после ≥1 дня","Correct after ≥1 day","הצלחה לאחר יום לפחות")}: {e.delayed}</p>}
            </div>;})}</div>
          <p className="text-xs mt-4 text-slate-600">{L("Только ответы на конкретные задания. Не измеряет свободную речь или общий уровень. Данные хранятся на этом устройстве, без аудио.","Only task answers; not a measure of free speech or overall level. Stored on this device, without audio.","רק תשובות למשימות; לא מדד לדיבור חופשי או לרמה כללית. הנתונים נשמרים במכשיר, ללא שמע.")}</p>
          {reset?<div className="mt-4"><p className="text-sm">{L("Очистить только данные нового курса? Существующий прогресс сохраняется.","Clear only new course evidence? Existing progress is preserved.","למחוק רק את נתוני הקורס החדש? ההתקדמות הקיימת נשמרת.")}</p><div className="flex gap-2 mt-2"><Button variant="destructive" onClick={()=>{const ok=eraseLearner();setSaved(ok);if(ok){const fresh=emptyLearner();setLearner(fresh);setTask(chooseTask(fresh,Date.now(),undefined,undefined,!!voice));setSkill(undefined);setAnswer("");setResult(null);}setReset(false);}}>{L("Очистить","Clear","מחיקה")}</Button><Button variant="outline" onClick={()=>setReset(false)}>{L("Отмена","Cancel","ביטול")}</Button></div></div>:
          <Button variant="ghost" className="mt-4 text-xs" onClick={()=>setReset(true)}><RotateCcw className="w-4 h-4 mr-1"/>{L("Сбросить данные курса","Reset course data","איפוס נתוני הקורס")}</Button>}
        </section>
      </div>
    </div>
  </div>
}