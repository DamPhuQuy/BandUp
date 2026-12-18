package studywell.iam.infrastructure.persistence;

import org.mapstruct.Mapper;
import org.mapstruct.Mapping;
import org.mapstruct.ReportingPolicy;

import studywell.iam.application.dto.User;
import studywell.iam.domain.model.UserAccount;

@Mapper(componentModel = "spring", unmappedTargetPolicy = ReportingPolicy.ERROR)
interface UserMapper {
    @Mapping(target = "display_name", source = "displayName")
    @Mapping(target = "created_at", source = "createdAt")
    User toUser(UserAccount account);
}
