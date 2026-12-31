import { useEffect } from 'react';
import { useVocab } from '../context/VocabContext';
import { getNextLesson, updateWordWidget } from '../lib/nextLesson';
import { DEFAULT_REMINDER_TIMES, syncReminderSchedule } from '../lib/reminders';
import { DEFAULT_DAILY_GOAL, computeLearningRoadmap, toLocalDateKey } from '../lib/roadmap';
import { startUsageTracking } from '../lib/usage';

/** Keeps the study time, the reminders and the home screen widget up to date; draws nothing. */
export function DeviceExtras() {
  const { words, reviewLogs, settings, isLoading } = useVocab();
  const enabled = Boolean(settings.reminderEnabled);
  const times = (settings.reminderTimes ?? DEFAULT_REMINDER_TIMES).join(',');
  const dailyGoal = settings.dailyGoalWords ?? DEFAULT_DAILY_GOAL;

  useEffect(() => startUsageTracking(), []);

  useEffect(() => {
    if (isLoading) return;
    // Answers come quickly after each other, the phone only needs the last state
    const timer = window.setTimeout(() => {
      const now = new Date();
      const lesson = getNextLesson(words);
      const { goalMet } = computeLearningRoadmap(words, reviewLogs, dailyGoal, now).daily;
      void updateWordWidget(lesson);
      void syncReminderSchedule({
        enabled,
        times: times.split(','),
        dailyGoal,
        lesson,
        doneDate: goalMet ? toLocalDateKey(now) : '',
      });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [isLoading, words, reviewLogs, enabled, times, dailyGoal]);

  return null;
}
