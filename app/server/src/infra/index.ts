// Drizzle による repository をまとめて作る（組み立てで使う）
import type { Db } from "../db/client.js";
import { drizzleAnswerRepository } from "./answerRepository.js";
import { drizzleAttendanceRepository } from "./attendanceRepository.js";
import { drizzleClubActivityRepository } from "./clubActivityRepository.js";
import { drizzleDemoRepository } from "./demoRepository.js";
import { drizzleEventRepository } from "./eventRepository.js";
import { drizzleImportRepository } from "./importRepository.js";
import { drizzleOptionRepository } from "./optionRepository.js";
import { drizzleParticipantRepository } from "./participantRepository.js";
import { drizzleQuestionRepository } from "./questionRepository.js";
import { drizzleSettingRepository } from "./settingRepository.js";
import { drizzleSurveyResponseRepository } from "./surveyResponseRepository.js";

export function createRepositories(db: Db) {
  return {
    settings: drizzleSettingRepository(db),
    options: drizzleOptionRepository(db),
    questions: drizzleQuestionRepository(db),
    events: drizzleEventRepository(db),
    clubActivities: drizzleClubActivityRepository(db),
    participants: drizzleParticipantRepository(db),
    attendances: drizzleAttendanceRepository(db),
    answers: drizzleAnswerRepository(db),
    demo: drizzleDemoRepository(db),
    imports: drizzleImportRepository(db),
    surveyResponses: drizzleSurveyResponseRepository(db),
  };
}
export type Repositories = ReturnType<typeof createRepositories>;
