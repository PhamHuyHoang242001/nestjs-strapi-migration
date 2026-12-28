import { MaToolTemplateStatus } from '@common/enums/ma-tool.enums';
import { BadRequestException } from '@nestjs/common';
import * as dayjs from 'dayjs';
import { CreateMaToolTemplateDto, MaToolSheetDto } from './dto';

const { DRAFT, SUBMIT, APPROVAL, REJECTED, ACTIVE, INACTIVE } = MaToolTemplateStatus;

const NEXT_STATUSES: Record<MaToolTemplateStatus, MaToolTemplateStatus[]> = {
  [DRAFT]: [SUBMIT],
  [SUBMIT]: [APPROVAL, REJECTED],
  [APPROVAL]: [ACTIVE],
  [ACTIVE]: [INACTIVE, SUBMIT, DRAFT],
  [INACTIVE]: [ACTIVE],
  [REJECTED]: [DRAFT, SUBMIT],
};

export const DELETABLE_STATUSES = [DRAFT, REJECTED, INACTIVE];

export const canMoveStatus = (from: MaToolTemplateStatus, to: MaToolTemplateStatus) =>
  (NEXT_STATUSES[from] ?? []).includes(to);

// An approved template whose start day has come goes live at once
export const isDue = (activatedAt: Date, now: Date = new Date()) => !dayjs(activatedAt).isAfter(now, 'day');

const refuse = (message: string): never => {
  throw new BadRequestException(message);
};

export function toSafeName(name: string): string {
  const trimmed = name.trim();
  if (!/^[A-Za-z0-9 _]+$/.test(trimmed)) refuse('Invalid name');
  return trimmed;
}

// A path on this site: no scheme, no spaces
export function assertImagePath(path: string): void {
  if (!/^\/(?!.*:\/\/)(?!.*www\.)[^\s]*$/.test(path)) refuse('Invalid imageUrl');
}

export function assertPeopleRules(uploaderIds: number[], approverIds: number[]): void {
  if (!uploaderIds.length) refuse('Invalid uploaderIds');
  if (!approverIds.length) refuse('Invalid approverIds');
  if (uploaderIds.some((id) => approverIds.includes(id))) {
    refuse('uploaderIds and approverIds must not contain duplicate values');
  }
}

function assertDistinct(values: Array<string | number>, message: string): void {
  if (new Set(values).size !== values.length) refuse(message);
}

export function assertSheetRules(sheets?: MaToolSheetDto[]): void {
  if (!sheets?.length) refuse('Invalid sheets');
  assertDistinct(sheets.map((sheet) => sheet.name), 'sheet name is duplicated');
  assertDistinct(sheets.map((sheet) => sheet.order), 'sheet order is duplicated');
  for (const { name, order, columns } of sheets) {
    if (!name?.trim()) refuse('name of sheet must be required');
    if (!order) refuse(`order of sheet ${name} must be required`);
    if (!columns?.length) refuse('columns of sheet must be required');
    for (const column of columns) {
      if (!column.name?.trim()) refuse('name of column must be required');
      if (!column.type) refuse(`type of column ${column.name} must be required`);
      if (!column.order) refuse(`order of column ${column.name} must be required`);
    }
    assertDistinct(columns.map((column) => column.name.toLowerCase()), 'column name is duplicated');
    assertDistinct(columns.map((column) => column.order), 'column order is duplicated');
  }
}

export function assertCreateRules(dto: CreateMaToolTemplateDto): void {
  if (![DRAFT, SUBMIT].includes(dto.status ?? DRAFT)) refuse('Invalid status');
  toSafeName(dto.name);
  if (dto.imageUrl) assertImagePath(dto.imageUrl);
  assertPeopleRules(dto.uploaderIds, dto.approverIds);
  assertSheetRules(dto.sheets);
}
