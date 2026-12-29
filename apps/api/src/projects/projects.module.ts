import { Module } from '@nestjs/common';

import { ProjectAccess } from '#/projects/project-access';
import { ProjectsController } from '#/projects/projects.controller';
import { ProjectsService } from '#/projects/projects.service';
import { SectionsController } from '#/projects/sections.controller';

// `DB` and `CLOCK` come from their global modules.
@Module({
	controllers: [ProjectsController, SectionsController],
	exports: [ProjectAccess],
	providers: [ProjectAccess, ProjectsService],
})
export class ProjectsModule {}
