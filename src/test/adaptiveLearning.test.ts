import { describe,it,expect,beforeEach } from "vitest";
import { TASKS, emptyLearner, chooseTask, recordEvidence, isCorrect, readLearner, persistLearner, eraseLearner, LEARNER_STORAGE_KEY, normalizeAnswer } from "@/lib/adaptiveLearning";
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
});