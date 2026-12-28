import { BiHubBiccDepartment } from '@modules/databases/bi-hub-bicc-department.entity';
import { BiHubCenter } from '@modules/databases/bi-hub-center.entity';
import { BiHubDepartment } from '@modules/databases/bi-hub-department.entity';
import { BiHubDescriptiveReport } from '@modules/databases/bi-hub-descriptive-report.entity';
import { BiHubDivision } from '@modules/databases/bi-hub-division.entity';
import { BiHubHistoryReport } from '@modules/databases/bi-hub-history-report.entity';
import { BiHubLabel } from '@modules/databases/bi-hub-label.entity';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { EntityManager, EntityTarget, In, IsNull } from 'typeorm';
import { ReportPeople } from './descriptive-report-format.helper';
import { UpdateDescriptiveReportDto } from './dto';

const toDate = (value: string | null | undefined) =>
  value === undefined ? undefined : value === null ? null : new Date(value);

// Request names -> columns. Only fields present in the request are returned, so the same map serves create and update.
export function toReportColumns(dto: UpdateDescriptiveReportDto): Partial<BiHubDescriptiveReport> {
  const columns = {
    name: dto.name?.trim(),
    requester: dto.requester,
    description: dto.description,
    report_type: dto.reportType,
    report_status: dto.reportStatus,
    report_status_active: dto.reportStatusActive,
    regular_type: dto.regularType,
    frequency_order_date: dto.frequency,
    is_sensitive: dto.isSensitive,
    txt_dim: dto.dim,
    txt_fact: dto.fact,
    order_date: toDate(dto.orderDate),
    due_date: toDate(dto.dueDate),
    sending_date: toDate(dto.sendingDate),
    ending_date: toDate(dto.endingDate),
    bicc_department_id: dto.biccDepartment,
    division_id: dto.division,
    center_id: dto.center,
    department_id: dto.department,
  };
  if (columns.name === '') throw new BadRequestException('Invalid name');
  return Object.fromEntries(
    Object.entries(columns).filter(([, value]) => value !== undefined),
  ) as Partial<BiHubDescriptiveReport>;
}

async function findUnit<T extends { id: number; name: string }>(manager: EntityManager, entity: EntityTarget<T>, id: number) {
  const unit = await manager
    .createQueryBuilder(entity, 'unit')
    .where('unit.id = :id', { id })
    .andWhere('unit.is_deleted IS NOT TRUE')
    .getOne();
  if (!unit) throw new NotFoundException('Division, center or department not found');
  return unit;
}

export async function buildBuName(
  manager: EntityManager,
  ids: { division_id: number; center_id: number; department_id: number },
): Promise<string> {
  const division = await findUnit(manager, BiHubDivision, ids.division_id);
  const center = await findUnit(manager, BiHubCenter, ids.center_id);
  const department = await findUnit(manager, BiHubDepartment, ids.department_id);
  return `${division.name}_${center.name}_${department.name}`;
}

export async function getBiccCode(manager: EntityManager, id: number): Promise<string> {
  return (await findUnit(manager, BiHubBiccDepartment, id)).code;
}

export async function setLabels(manager: EntityManager, reportId: number, wanted: number[], current: number[]) {
  const labelIds = [...new Set(wanted)];
  if (labelIds.length) {
    const found = await manager.count(BiHubLabel, { where: { id: In(labelIds), deleted_at: IsNull() } });
    if (found !== labelIds.length) throw new BadRequestException('Label not found');
  }
  await manager.createQueryBuilder().relation(BiHubDescriptiveReport, 'labels').of(reportId).addAndRemove(labelIds, current);
}

// Loads what a snapshot and a history row need
export function loadFullReport(manager: EntityManager, id: number): Promise<BiHubDescriptiveReport | null> {
  return manager
    .createQueryBuilder(BiHubDescriptiveReport, 'report')
    .leftJoinAndSelect('report.bicc_department', 'bicc_department')
    .leftJoinAndSelect('report.division', 'division')
    .leftJoinAndSelect('report.center', 'center')
    .leftJoinAndSelect('report.department', 'department')
    .leftJoinAndSelect('report.labels', 'label')
    .leftJoinAndSelect('report.files', 'file', 'file.lastest_version = true')
    .where('report.id = :id', { id })
    .andWhere('report.is_deleted IS NOT TRUE')
    .getOne();
}

// A history row keeps the values of the report as they were right after the change
export function toHistoryRow(
  report: BiHubDescriptiveReport,
  people: ReportPeople,
  change: { action: string; userId: number; changeLog: Record<string, any>; isChangeLink: boolean },
): Partial<BiHubHistoryReport> {
  const file = report.files?.find((item) => item.lastest_version);
  return {
    action: change.action,
    action_at: new Date(),
    created_by_user_id: change.userId,
    updated_by_user_id: change.userId,
    change_log: change.changeLog,
    is_change_link: change.isChangeLink,
    report_id: report.id,
    name: report.name,
    code: report.code,
    requester: report.requester,
    report_type: report.report_type,
    regular_type: report.regular_type,
    frequency_order_date: report.frequency_order_date,
    progress_status: report.progress_status,
    report_status: report.report_status,
    report_status_active: report.report_status_active,
    order_date: report.order_date,
    sending_date: report.sending_date,
    due_date: report.due_date,
    ending_date: report.ending_date,
    description: report.description,
    txt_dim: report.txt_dim,
    txt_fact: report.txt_fact,
    bu_name: report.bu_name,
    is_sensitive: report.is_sensitive,
    bicc_department_id: report.bicc_department_id,
    bicc_department_name: report.bicc_department?.name,
    bicc_department_code: report.bicc_department?.code,
    division_id: report.division_id,
    division_name: report.division?.name,
    center_id: report.center_id,
    center_name: report.center?.name,
    department_id: report.department_id,
    department_name: report.department?.name,
    version: report.version,
    original_report_id: report.original_report_id,
    average_ratings: report.average_ratings,
    report_files_id: file?.id,
    report_files_name: file?.file_name,
    report_files_url: file?.file_url,
    report_files_type: file?.type,
    labels: (report.labels || []).map((label) => ({ id: label.id, name: label.name })),
    pic: people.pic,
    admins: people.admins,
  };
}
