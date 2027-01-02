import { Module } from '@nestjs/common';

import { InternalScheduler } from '#/jobs/internal-scheduler';
import { JobRunner } from '#/jobs/job-runner';
import { JobsController } from '#/jobs/jobs.controller';
import { MaintenanceReminders } from '#/maintenance/maintenance-reminders';
import { NotificationsModule } from '#/notifications/notifications.module';
import { RetentionModule } from '#/retention/retention.module';
import { TaskReminders } from '#/tasks/task-reminders';

// `DB`, `APP_CONFIG` and `CLOCK` come from their global modules.
@Module({
	controllers: [JobsController],
	imports: [NotificationsModule, RetentionModule],
	providers: [InternalScheduler, JobRunner, MaintenanceReminders, TaskReminders],
})
export class JobsModule {}
