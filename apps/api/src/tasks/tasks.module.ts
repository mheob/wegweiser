import { Module } from '@nestjs/common';

import { ProjectsModule } from '#/projects/projects.module';
import { TasksController } from '#/tasks/tasks.controller';
import { TasksService } from '#/tasks/tasks.service';

// `DB` and `CLOCK` come from their global modules, `ProjectAccess` from the projects.
@Module({
	controllers: [TasksController],
	imports: [ProjectsModule],
	providers: [TasksService],
})
export class TasksModule {}
