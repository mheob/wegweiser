import { Module } from '@nestjs/common';

import { NotificationsModule } from '#/notifications/notifications.module';
import { ProjectsModule } from '#/projects/projects.module';
import { CommentsController } from '#/tasks/comments.controller';
import { CommentsService } from '#/tasks/comments.service';
import { MyTasksController } from '#/tasks/my-tasks.controller';
import { TasksController } from '#/tasks/tasks.controller';
import { TasksService } from '#/tasks/tasks.service';

// `DB` and `CLOCK` come from their global modules, `ProjectAccess` from the projects, the
// dispatcher from the notifications.
@Module({
	controllers: [CommentsController, MyTasksController, TasksController],
	imports: [NotificationsModule, ProjectsModule],
	providers: [CommentsService, TasksService],
})
export class TasksModule {}
