import { Module } from '@nestjs/common';

import { FieldValuesService } from '#/fields/field-values.service';
import { FieldsController } from '#/fields/fields.controller';
import { FieldsService } from '#/fields/fields.service';
import { ProjectsModule } from '#/projects/projects.module';

// `DB` comes from its global module, `ProjectAccess` from the projects.
@Module({
	controllers: [FieldsController],
	imports: [ProjectsModule],
	providers: [FieldsService, FieldValuesService],
})
export class FieldsModule {}
