// Drizzle による repository をまとめて作る（組み立てで使う）
import type { Db } from "../db/client.js";
import { drizzleAttendanceRepository } from "./attendanceRepository.js";
import { drizzleClubActivityRepository } from "./clubActivityRepository.js";
import { drizzleEventRepository } from "./eventRepository.js";
import { drizzleOptionRepository } from "./optionRepository.js";
import { drizzleParticipantRepository } from "./participantRepository.js";
import { drizzleQuestionRepository } from "./questionRepository.js";
import { drizzleSettingRepository } from "./settingRepository.js";

export function createRepositories(db: Db) {
  return {
    settings: drizzleSettingRepository(db),
    options: drizzleOptionRepository(db),
    questions: drizzleQuestionRepository(db),
    events: drizzleEventRepository(db),
    clubActivities: drizzleClubActivityRepository(db),
    participants: drizzleParticipantRepository(db),
    attendances: drizzleAttendanceRepository(db),
  };
}
export type Repositories = ReturnType<typeof createRepositories>;
