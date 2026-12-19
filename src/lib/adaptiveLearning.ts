// A compact, independently scored evidence model. Not a CEFR assessment.
export type Skill = "tense" | "gender" | "preposition" | "pronoun" | "syntax" | "binyan" | "vocabulary" | "listening";
export type Locale = "ru" | "en" | "he";
export type Localized = Record<Locale, string>;
export type Task = { id: string; skill: Skill; mode: "production" | "recognition"; prompt: Localized; context: string; answers: string[]; choices?: string[]; explanation: Localized; route: string; transfer?: boolean; audioText?:string; localizedChoices?:Record<Locale,string[]>; localizedAnswers?:Record<Locale,string[]> };
export const SKILLS: Record<Skill, Localized> = {
  tense: {ru:"Времена глаголов",en:"Verb tenses",he:"זמני פועל"},
  gender: {ru:"Согласование рода",en:"Gender agreement",he:"התאמת מין"},
  preposition: {ru:"Предлоги",en:"Prepositions",he:"מילות יחס"},
  pronoun: {ru:"Местоимения",en:"Pronouns",he:"כינויי גוף"},
  syntax: {ru:"Порядок слов",en:"Sentence structure",he:"מבנה המשפט"},
  binyan: {ru:"Биньяны",en:"Verb patterns",he:"בניינים"},
  vocabulary: {ru:"Лексика",en:"Vocabulary",he:"אוצר מילים"},
  listening: {ru:"Аудирование",en:"Listening",he:"הבנת הנשמע"},
};
const L = (ru: string,en: string,he: string): Localized => ({ru,en,he});
export const TASKS: Task[] = [
  {id:"past-go",skill:"tense",mode:"production",prompt:L("Вчера я ходил в магазин. Вставьте глагол ללכת.","Yesterday I went to the shop. Fill the verb ללכת.","השלימו את הפועל ללכת בזמן עבר."),context:"אתמול ___ לחנות.",answers:["הלכתי"],explanation:L("В прошедшем времени, первое лицо: הלכתי.","First person past: הלכתי.","בגוף ראשון בעבר: הלכתי."),route:"/dictionary"},
  {id:"past-eat",skill:"tense",mode:"production",prompt:L("Вчера я ел дома. Вставьте глагол לאכול.","Yesterday I ate at home. Fill the verb לאכול.","השלימו את הפועל לאכול בזמן עבר."),context:"אתמול ___ בבית.",answers:["אכלתי"],explanation:L("Прошедшее время, первое лицо: אכלתי.","First person past: אכלתי.","בגוף ראשון בעבר: אכלתי."),route:"/dictionary"},
  {id:"female-work",skill:"gender",mode:"production",prompt:L("Я работаю в банке (говорит женщина).","I work at a bank (female speaker).","השלימו את הפועל לעבוד בנקבה."),context:"אני ___ בבנק.",answers:["עובדת"],explanation:L("В настоящем времени женский род: עובדת.","Feminine present form: עובדת.","צורת נקבה בהווה: עובדת."),route:"/games/guess-form"},
  {id:"male-work",skill:"gender",mode:"production",prompt:L("Я работаю в школе (говорит мужчина).","I work at a school (male speaker).","השלימו את הפועל לעבוד בזכר."),context:"אני ___ בבית ספר.",answers:["עובד"],explanation:L("В настоящем времени мужской род: עובד.","Masculine present form: עובד.","צורת זכר בהווה: עובד."),route:"/games/guess-form"},
  {id:"wait-for",skill:"preposition",mode:"production",prompt:L("Я жду друга. Вставьте предлог.","I am waiting for a friend. Fill the preposition.","השלימו את מילת היחס."),context:"אני מחכה ___חבר.",answers:["ל"],explanation:L("Глагол לחכות требует ל־.","לחכות takes ל־.","הפועל לחכות מצריך ל־."),route:"/prepositions"},
  {id:"talk-with",skill:"preposition",mode:"production",prompt:L("Она разговаривает с учителем.","She is talking with the teacher.","השלימו את מילת היחס."),context:"היא מדברת ___ המורה.",answers:["עם"],explanation:L("לדבר עם — разговаривать с кем-либо.","לדבר עם means to talk with someone.","מדברים עם מישהו."),route:"/prepositions"},
  {id:"my-book",skill:"pronoun",mode:"production",prompt:L("Это моя книга.","This is my book.","השלימו: הספר שייך לי."),context:"זה הספר ___.",answers:["שלי"],explanation:L("שלי — мой, моя, моё, мои.","שלי means mine.","שלי מציין שייכות לדובר."),route:"/pronoun-forms"},
  {id:"her-bag",skill:"pronoun",mode:"production",prompt:L("Это её сумка.","This is her bag.","השלימו: התיק שייך לה."),context:"זה התיק ___.",answers:["שלה"],explanation:L("שלה — её.","שלה means hers.","שלה מציין שייכות לאישה."),route:"/pronoun-forms"},
  {id:"direct-object",skill:"syntax",mode:"production",prompt:L("Я видел фильм. Вставьте показатель определённого дополнения.","I saw the movie. Add the definite object marker.","השלימו את מילת היחס לפני מושא מיודע."),context:"ראיתי ___ הסרט.",answers:["את"],explanation:L("Перед определённым прямым дополнением ставится את.","Use את before a definite direct object.","את באה לפני מושא ישיר מיודע."),route:"/prepositions"},
  {id:"direct-object2",skill:"syntax",mode:"production",prompt:L("Я купил эту книгу.","I bought this book.","השלימו את מילת היחס לפני מושא מיודע."),context:"קניתי ___ הספר הזה.",answers:["את"],explanation:L("את перед определённым прямым дополнением.","את marks a definite direct object.","את לפני מושא ישיר מיודע."),route:"/prepositions"},
  {id:"pattern-speak",skill:"binyan",mode:"recognition",prompt:L("Какой биньян у глагола לדבר?","Which pattern is לדבר?","לאיזה בניין שייך הפועל לדבר?"),context:"לדבר",answers:["פיעל"],choices:["פעל","פיעל","הפעיל"],explanation:L("לדבר относится к פיעל.","לדבר is Pi'el.","לדבר שייך לבניין פיעל."),route:"/games/guess-binyan"},
  {id:"pattern-wear",skill:"binyan",mode:"recognition",prompt:L("Определите биньян להתלבש.","Identify the pattern of להתלבש.","לאיזה בניין שייך להתלבש?"),context:"להתלבש",answers:["התפעל"],choices:["נפעל","פיעל","התפעל"],explanation:L("להתלבש относится к התפעל.","להתלבש is Hitpa'el.","להתלבש שייך לבניין התפעל."),route:"/games/guess-binyan"},
  {id:"appointment",skill:"vocabulary",mode:"production",prompt:L("Заполните: я хочу записаться на приём.","Complete: I want to book an appointment.","השלימו את המילה המתאימה לקביעת פגישה במרפאה."),context:"אני רוצה לקבוע ___.",answers:["תור"],explanation:L("לקבוע תור — записаться на приём.","לקבוע תור means to book an appointment.","קובעים תור במרפאה."),route:"/street-talk"},
  {id:"price",skill:"vocabulary",mode:"production",prompt:L("Сколько это стоит?","How much does this cost?","השלימו את השאלה על המחיר."),context:"כמה זה ___?",answers:["עולה"],explanation:L("כמה זה עולה? — сколько это стоит?","כמה זה עולה? asks the price.","כמה זה עולה? שאלה על המחיר."),route:"/street-talk"},
  {id:"transfer-past",skill:"tense",mode:"production",transfer:true,prompt:L("На прошлой неделе я написал письмо. Вставьте глагол לכתוב.","Last week I wrote a letter. Fill לכתוב.","השלימו את הפועל לכתוב בעבר."),context:"בשבוע שעבר ___ מכתב.",answers:["כתבתי"],explanation:L("Первое лицо прошедшего времени: כתבתי.","First person past: כתבתי.","גוף ראשון בעבר: כתבתי."),route:"/dictionary"},
  {id:"transfer-gender",skill:"gender",mode:"production",transfer:true,prompt:L("Она читает книгу. Вставьте читать.","She reads a book. Fill 'reads'.","השלימו את הפועל לקרוא בנקבה."),context:"היא ___ ספר.",answers:["קוראת"],explanation:L("Женский род: קוראת.","Feminine present: קוראת.","נקבה בהווה: קוראת."),route:"/games/guess-form"},
  {id:"transfer-prep",skill:"preposition",mode:"production",transfer:true,prompt:L("Он разговаривает с соседом. Вставьте предлог.","He is talking with the neighbour. Fill the preposition.","השלימו את מילת היחס לפני השכן."),context:"הוא מדבר ___ השכן.",answers:["עם"],explanation:L("לדבר עם — говорить с.","לדבר עם — talk with.","מדברים עם מישהו."),route:"/prepositions"},
  {id:"transfer-pronoun",skill:"pronoun",mode:"production",transfer:true,prompt:L("Это её телефон.","This is her phone.","השלימו: הטלפון שייך לה."),context:"זה הטלפון ___.",answers:["שלה"],explanation:L("שלה — её.","שלה — hers.","שלה מציין שייכות לאישה."),route:"/pronoun-forms"},
  {id:"transfer-syntax",skill:"syntax",mode:"production",transfer:true,prompt:L("Я открыл дверь. Вставьте показатель определённого дополнения.","I opened the door. Fill the definite object marker.","השלימו את מילת היחס לפני מושא מיודע."),context:"פתחתי ___ הדלת.",answers:["את"],explanation:L("Перед определённым дополнением: את.","Before a definite direct object: את.","לפני מושא ישיר מיודע: את."),route:"/prepositions"},
  {id:"transfer-binyan",skill:"binyan",mode:"production",transfer:true,prompt:L("Напишите название биньяна глагола לספר.","Write the name of the verb pattern of לספר.","כתבו את שם הבניין של לספר."),context:"לספר",answers:["פיעל"],explanation:L("לספר — пиэль (פיעל).","לספר — Pi'el.","לספר שייך לפיעל."),route:"/games/guess-binyan"},
  {id:"transfer-vocab",skill:"vocabulary",mode:"production",transfer:true,prompt:L("У меня назначен приём на завтра. Вставьте слово приём.","I have an appointment tomorrow. Fill 'appointment'.","השלימו את המילה המתאימה לפגישה במרפאה."),context:"יש לי ___ למחר.",answers:["תור"],explanation:L("יש לי תור — у меня запись на приём.","יש לי תור means I have an appointment.","תור הוא מועד שנקבע מראש."),route:"/street-talk"},
  {id:"vocab-recognition-commission",skill:"vocabulary",mode:"recognition",prompt:L("Выберите значение слова.","Choose the meaning of the word.","בחרו את פירוש המילה."),context:"עמלה",answers:["комиссия"],localizedChoices:{ru:["комиссия","встреча","остановка"],en:["fee","meeting","stop"],he:["תשלום על שירות","מפגש","תחנה"]},localizedAnswers:{ru:["комиссия"],en:["fee"],he:["תשלום על שירות"]},explanation:L("עמלה — комиссия за услугу.","עמלה means a service fee.","עמלה היא תשלום על שירות."),route:"/street-talk"},
  {id:"vocab-recall-commission",skill:"vocabulary",mode:"production",prompt:L("Напишите по-ивритски: комиссия за услугу.","Write in Hebrew: a service fee.","כתבו את המילה לתשלום על שירות."),context:"___",answers:["עמלה"],explanation:L("עמלה — комиссия.","עמלה means fee.","עמלה היא תשלום על שירות."),route:"/street-talk"},
  {id:"vocab-recognition-delay",skill:"vocabulary",mode:"recognition",prompt:L("Выберите значение слова.","Choose the meaning of the word.","בחרו את פירוש המילה."),context:"עיכוב",answers:["задержка"],localizedChoices:{ru:["встреча","задержка","возврат"],en:["meeting","delay","refund"],he:["מפגש","איחור","החזר"]},localizedAnswers:{ru:["задержка"],en:["delay"],he:["איחור"]},explanation:L("עיכוב — задержка.","עיכוב means delay.","עיכוב הוא איחור או השהיה."),route:"/street-talk"},
  {id:"vocab-recall-delay",skill:"vocabulary",mode:"production",prompt:L("Заполните: возникла задержка.","Complete: there is a delay.","השלימו מילה שמשמעותה השהיה."),context:"יש ___.",answers:["עיכוב","איחור"],explanation:L("עיכוב / איחור — задержка.","עיכוב or איחור means delay.","עיכוב או איחור מציינים השהיה."),route:"/street-talk"},
  {id:"listening-time",skill:"listening",mode:"recognition",prompt:L("Прослушайте и выберите услышанную фразу.","Listen and select the phrase you hear.","האזינו ובחרו את המשפט ששמעתם."),context:"",audioText:"יש לי תור מחר",answers:["יש לי תור מחר"],choices:["יש לי תור היום","יש לי תור מחר","אין לי תור מחר"],explanation:L("מחר — завтра.","מחר means tomorrow.","מחר — ביום הבא."),route:"/street-talk"},
  {id:"listening-where",skill:"listening",mode:"recognition",prompt:L("Прослушайте и выберите услышанную фразу.","Listen and select the phrase you hear.","האזינו ובחרו את המשפט ששמעתם."),context:"",audioText:"איפה תחנת הרכבת",answers:["איפה תחנת הרכבת"],choices:["איפה תחנת האוטובוס","איפה תחנת הרכבת","מתי מגיעה הרכבת"],explanation:L("תחנת הרכבת — железнодорожная станция.","תחנת הרכבת means train station.","תחנת הרכבת היא המקום שבו עולים ויורדים נוסעים."),route:"/street-talk"},
];
const DAY = 86_400_000;
export const LEARNER_STORAGE_KEY = "hebrew999.adaptive.v1";
export type Evidence = { attempts:number; correct:number; consecutive:number; lastAt:number; dueAt:number; delayedCorrect:number; firstPass?:boolean; delayedAttempts?:number; delayedPassTracked?:number; repeatAfterMiss?:number; recurringMiss?:number; lastPass?:boolean };
export type Learner = { version:1; items:Record<string,Evidence>; recognitionReports?:{reviewed:number;misses:number} };
export function emptyLearner(): Learner { return {version:1,items:{}}; }
export function readLearner(): Learner {
  try {
    const raw = JSON.parse(localStorage.getItem(LEARNER_STORAGE_KEY) || "null");
    if (!raw || raw.version !== 1 || !raw.items || typeof raw.items !== "object") return emptyLearner();
    const items:Record<string,Evidence> = {};
    for (const task of TASKS) {
      const e = raw.items[task.id];
      if (e && ["attempts","correct","consecutive","lastAt","dueAt","delayedCorrect"].every(k => Number.isFinite(e[k]) && e[k]>=0)
        && e.correct<=e.attempts && e.consecutive<=e.correct && e.delayedCorrect<=e.correct) items[task.id]=e;
    }
    const rr=raw.recognitionReports;
    const recognitionReports=rr && Number.isInteger(rr.reviewed) && Number.isInteger(rr.misses) && rr.misses>=0 && rr.reviewed>=rr.misses ? {reviewed:rr.reviewed,misses:rr.misses}:undefined;
    return recognitionReports ? {version:1,items,recognitionReports} : {version:1,items};
  } catch { return emptyLearner(); }
}
export function persistLearner(learner:Learner): boolean {
  try {localStorage.setItem(LEARNER_STORAGE_KEY,JSON.stringify(learner));return true;}catch{return false;}
}
export function eraseLearner():boolean {
  try {localStorage.removeItem(LEARNER_STORAGE_KEY);return true;} catch{return false;}
}
export function normalizeAnswer(value:string):string {
  return value.trim().normalize("NFC").replace(/[\u0591-\u05BD\u05BF-\u05C7]/g,"").replace(/[\u200e\u200f\u202a-\u202e]/g,"").replace(/[.!?,;:״׳'"]+$/g,"").trim().replace(/\s+/g," ");
}
export function isCorrect(task:Task,answer:string,locale:Locale="ru"):boolean {
  return (task.localizedAnswers?.[locale]||task.answers).some(a=>normalizeAnswer(a)===normalizeAnswer(answer));
}
export function recordEvidence(learner:Learner, task:Task, pass:boolean, now=Date.now()):Learner {
  const old=learner.items[task.id];
  const consecutive=pass?(old?.consecutive||0)+1:0;
  const intervals=[1,3,7,14,30,60];
  const delayedAttempt=!!old&&now-old.lastAt>=DAY;
  const delayed=pass&&delayedAttempt;
  const afterMiss=old?.lastPass===false;
  const evidence:Evidence={
    attempts:(old?.attempts||0)+1,correct:(old?.correct||0)+(pass?1:0),
    consecutive,lastAt:now,dueAt:now+(pass?intervals[Math.min(consecutive-1,intervals.length-1)]*DAY:10*60_000),
    delayedCorrect:(old?.delayedCorrect||0)+(delayed?1:0),
    firstPass:old ? old.firstPass : pass,
    lastPass:pass,
    delayedAttempts:(old?.delayedAttempts||0)+(delayedAttempt?1:0),
    delayedPassTracked:(old?.delayedPassTracked||0)+(delayed?1:0),
    repeatAfterMiss:(old?.repeatAfterMiss||0)+(afterMiss?1:0),
    recurringMiss:(old?.recurringMiss||0)+(afterMiss&&!pass?1:0)
  };
  return {...learner,items:{...learner.items,[task.id]:evidence}};
}
export function chooseTask(learner:Learner,now=Date.now(),exclude?:string,preferred?:Skill,allowAudio=true):Task|undefined {
  const available=TASKS.filter(t=>t.id!==exclude && (allowAudio||!t.audioText) && (!preferred||t.skill===preferred));
  const due=available.filter(t=>learner.items[t.id] && learner.items[t.id].dueAt<=now)
    .sort((a,b)=>learner.items[a.id].dueAt-learner.items[b.id].dueAt);
  if(due.length)return due[0];
  const unseen=available.filter(t=>!learner.items[t.id]);
  // First sample every skill, then choose its other context (transfer).
  return unseen.filter(t=>!t.transfer||TASKS.filter(base=>base.skill===t.skill&&!base.transfer).every(base=>learner.items[base.id])).sort((a,b)=>available.filter(t=>t.skill===a.skill&&learner.items[t.id]).length-available.filter(t=>t.skill===b.skill&&learner.items[t.id]).length)[0];
}
export function skillEvidence(learner:Learner,skill:Skill) {
  const tasks=TASKS.filter(t=>t.skill===skill), seen=tasks.filter(t=>learner.items[t.id]);
  return {tested:seen.length,total:tasks.length,attempts:seen.reduce((n,t)=>n+learner.items[t.id].attempts,0),
    correct:seen.reduce((n,t)=>n+learner.items[t.id].correct,0),delayed:seen.reduce((n,t)=>n+learner.items[t.id].delayedCorrect,0),
    due:seen.filter(t=>learner.items[t.id].dueAt<=Date.now()).length};
}

export function learningMetrics(learner:Learner) {
  const aggregate=(tasks:Task[])=>tasks.reduce((acc,t)=>{
    const e=learner.items[t.id]; if(!e)return acc;
    return {attempts:acc.attempts+e.attempts,correct:acc.correct+e.correct,
      first:acc.first+(e.firstPass===true?1:0),firstCount:acc.firstCount+(typeof e.firstPass==="boolean"?1:0),
      delayed:acc.delayed+(e.delayedPassTracked||0),delayedCount:acc.delayedCount+(e.delayedAttempts||0),
      recurring:acc.recurring+(e.recurringMiss||0),repeatCount:acc.repeatCount+(e.repeatAfterMiss||0)};
  },{attempts:0,correct:0,first:0,firstCount:0,delayed:0,delayedCount:0,recurring:0,repeatCount:0});
  return {production:aggregate(TASKS.filter(t=>t.mode==="production")),recognition:aggregate(TASKS.filter(t=>t.mode==="recognition")),transfer:aggregate(TASKS.filter(t=>t.transfer)),vocabRecall:aggregate(TASKS.filter(t=>t.skill==="vocabulary"&&t.mode==="production")),vocabRecognition:aggregate(TASKS.filter(t=>t.skill==="vocabulary"&&t.mode==="recognition")),all:aggregate(TASKS)};
}

export function reportRecognition(missed:boolean):boolean {
  const learner=readLearner();
  const prior=learner.recognitionReports||{reviewed:0,misses:0};
  return persistLearner({...learner,recognitionReports:{reviewed:prior.reviewed+1,misses:prior.misses+(missed?1:0)}});
}
