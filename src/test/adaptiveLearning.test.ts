import { describe,it,expect,beforeEach } from "vitest";
import { TASKS, emptyLearner, chooseTask, recordEvidence, isCorrect, readLearner, persistLearner, eraseLearner, LEARNER_STORAGE_KEY, normalizeAnswer, learningMetrics } from "@/lib/adaptiveLearning";
const DAY=86400000;
describe("adaptive practice evidence",()=>{
 beforeEach(()=>localStorage.clear());
 it("samples a new skill before repeating",()=>{
   const first=chooseTask(emptyLearner(),0)!;
   expect(first.mode).toBe("production");
   const next=recordEvidence(emptyLearner(),first,true,0);
   expect(chooseTask(next,1)?.skill).not.toBe(first.skill);
   expect(next.items[first.id].dueAt).toBe(DAY);
 });
 it("prioritizes overdue tasks and uses delayed evidence only after a day",()=>{
   const t=TASKS[0];
   const first=recordEvidence(emptyLearner(),t,false,0);
   expect(chooseTask(first,10*60000)?.id).toBe(t.id);
   const next=recordEvidence(first,t,true,10*60000);
   expect(next.items[t.id].delayedCorrect).toBe(0);
   const late=recordEvidence(next,t,true,DAY+10*60000);
   expect(late.items[t.id].delayedCorrect).toBe(1);
   expect(late.items[t.id].dueAt).toBe(4*DAY+10*60000);
 });
 it("accepts pointed Hebrew but rejects an incorrect target form",()=>{
   expect(normalizeAnswer(" הָלַכְתִּי. ")).toBe("הלכתי");
   expect(isCorrect(TASKS[0],"הלכתי")).toBe(true);
   expect(isCorrect(TASKS[0],"הולך")).toBe(false);
 });
 it("preserves legacy progress and isolates resets",()=>{
   localStorage.setItem("miriam-learning-v1","legacy");
   const learner=recordEvidence(emptyLearner(),TASKS[0],true,100);
   expect(persistLearner(learner)).toBe(true);
   expect(readLearner()).toEqual(learner);
   expect(eraseLearner()).toBe(true);
   expect(localStorage.getItem("miriam-learning-v1")).toBe("legacy");
   localStorage.setItem(LEARNER_STORAGE_KEY,"not JSON");
   expect(readLearner()).toEqual(emptyLearner());
 });
 it("separates transfer, delayed and recurrent misses from total attempts",()=>{
   const base=TASKS.filter(t=>t.skill==="tense"&&!t.transfer);
   let l=emptyLearner();
   for(const t of base) l=recordEvidence(l,t,true,0);
   const transfer=chooseTask(l,1,undefined,"tense")!;
   expect(transfer.transfer).toBe(true);
   l=recordEvidence(l,transfer,false,1);
   l=recordEvidence(l,transfer,false,600001);
   l=recordEvidence(l,transfer,true,DAY+600001);
   const m=learningMetrics(l);
   expect(m.transfer.firstCount).toBe(1);
   expect(m.transfer.first).toBe(0);
   expect(m.all.delayed).toBe(1);
   expect(m.all.delayedCount).toBe(1);
   expect(m.all.recurring).toBe(1);
   expect(m.all.repeatCount).toBe(2);
 });
 it("uses requested locale for vocabulary recognition and excludes unsupported audio",()=>{
   const t=TASKS.find(t=>t.id==="vocab-recognition-commission")!;
   expect(isCorrect(t,"fee","en")).toBe(true);
   expect(isCorrect(t,"комиссия","en")).toBe(false);
   expect(chooseTask(emptyLearner(),0,undefined,"listening",false)).toBeUndefined();
   expect(chooseTask(emptyLearner(),0,undefined,"listening",true)?.audioText).toBeTruthy();
 });
});
