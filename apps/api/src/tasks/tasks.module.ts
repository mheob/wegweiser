import { Module } from '@nestjs/common';

import { ProjectsModule } from '#/projects/projects.module';
import { MyTasksController } from '#/tasks/my-tasks.controller';
import { TasksController } from '#/tasks/tasks.controller';
import { TasksService } from '#/tasks/tasks.service';

// `DB` and `CLOCK` come from their global modules, `ProjectAccess` from the projects.
@Module({
	controllers: [MyTasksController, TasksController],
	imports: [ProjectsModule],
	providers: [TasksService],
})
export class TasksModule {}
