import { Module } from '@nestjs/common';
import { FmRegisterController } from './register/fm-register.controller';
import { FmRegisterService } from './register/fm-register.service';

/** FM domain (docs/15-build/REPOSITORY_STRUCTURE.md). Never imports strata/* internals. */
@Module({
  controllers: [FmRegisterController],
  providers: [FmRegisterService],
  exports: [FmRegisterService],
})
export class FmModule {}
