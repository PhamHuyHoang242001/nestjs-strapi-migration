import { MaToolDataServiceCenter } from '@modules/databases/ma-tool-data-service-center.entity';
import { GROUP_LINK, namesGroup } from '@modules/ma-tool-config/common/ma-tool-people.helper';
import { parseIds } from '@modules/ma-tool-config/common/ma-tool-query.helper';
import { DataSource, SelectQueryBuilder } from 'typeorm';

export const CENTER_SORT_MAP = {
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  module_name: 'module_name',
  module_code: 'module_code',
};

export function centerQuery(dataSource: DataSource) {
  return dataSource.getRepository(MaToolDataServiceCenter).createQueryBuilder('c').where('c.is_deleted IS NOT TRUE');
}

export function applyCenterFilters(
  qb: SelectQueryBuilder<MaToolDataServiceCenter>,
  query: { keyword?: string; groupAdminIds?: string; updatedByIds?: string },
) {
  const keyword = query.keyword?.trim();
  if (keyword) {
    qb.andWhere('(c.module_name ILIKE :kw OR c.module_code ILIKE :kw OR c.description ILIKE :kw)', {
      kw: `%${keyword}%`,
    });
  }
  const groupIds = parseIds(query.groupAdminIds);
  if (groupIds.length) qb.andWhere(namesGroup(GROUP_LINK.DATA_SERVICE_CENTER, 'c', 'groupIds'), { groupIds });
  const updaterIds = parseIds(query.updatedByIds);
  if (updaterIds.length) qb.andWhere('c.updated_by_user_id = ANY(:updaterIds)', { updaterIds });
  return qb;
}

// What everyone may see. Management screens add the CMS link, groups and authors
export const formatCenter = (center: MaToolDataServiceCenter) => ({
  id: center.id,
  module_code: center.module_code,
  module_name: center.module_name,
  data_type: center.data_type,
  description: center.description,
  call_to_action_text: center.call_to_action_text,
  image_url: center.image_url,
  module_status: center.center_status,
  link_portal: center.link_portal,
  createdAt: center.created_at,
  updatedAt: center.updated_at,
});
