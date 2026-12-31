import { Module } from '@nestjs/common';

import { FieldsController } from '#/fields/fields.controller';
import { FieldsService } from '#/fields/fields.service';
import { ProjectsModule } from '#/projects/projects.module';

// `DB` comes from its global module, `ProjectAccess` from the projects.
@Module({
	controllers: [FieldsController],
	imports: [ProjectsModule],
	providers: [FieldsService],
})
export class FieldsModule {}
