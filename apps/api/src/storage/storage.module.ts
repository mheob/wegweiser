import path from 'node:path';

import { Global, type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';

import { CLOCK, type Clock } from '#/common/clock';
import { APP_CONFIG, type AppConfig } from '#/config';
import { DiskStorage } from '#/storage/disk-storage';
import { FILE_STORAGE, type FileStorage } from '#/storage/file-storage';
import { DiskStorageOnly, UploadsController } from '#/storage/uploads.controller';

// Global, so that later feature modules can inject `FILE_STORAGE`. `APP_CONFIG` and `CLOCK` come
// from their global modules.
@Global()
@Module({
	controllers: [UploadsController],
	exports: [FILE_STORAGE],
	providers: [
		{
			inject: [APP_CONFIG, CLOCK],
			provide: FILE_STORAGE,
			useFactory: (config: AppConfig, clock: Clock): FileStorage | null =>
				config.fileStorageDir === undefined
					? null
					: new DiskStorage({
							authSecret: config.authSecret,
							clock,
							folder: path.resolve(config.fileStorageDir),
						}),
		},
	],
})
export class StorageModule implements NestModule {
	public configure(consumer: MiddlewareConsumer): void {
		consumer.apply(DiskStorageOnly).forRoutes(UploadsController);
	}
}
