// 紙アンケートの回答（survey_responses 表）の Drizzle 実装。名前の列は選ばない（管理 API に出さない）
import { asc, getTableColumns } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { surveyResponses } from "../db/schema.js";
import type { SurveyResponseRepository } from "../usecase/ports.js";

const { name: _name, ...columns } = getTableColumns(surveyResponses);

export function drizzleSurveyResponseRepository(db: Db): SurveyResponseRepository {
  return {
    async list() {
      return db.select(columns).from(surveyResponses).orderBy(asc(surveyResponses.surveyedOn), asc(surveyResponses.sourceRef), asc(surveyResponses.id));
    },
  };
}
