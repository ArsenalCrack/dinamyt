import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { AcademyController } from './academy.controller';
import { AcademyService } from './academy.service';

@Module({
  imports: [AuthModule, OrganizationsModule],
  controllers: [AcademyController],
  providers: [AcademyService],
})
export class AcademyModule {}
