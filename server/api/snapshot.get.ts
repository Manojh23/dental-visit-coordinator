import { repository } from "../utils/repository";
export default defineEventHandler((event) => repository(event).snapshot());
