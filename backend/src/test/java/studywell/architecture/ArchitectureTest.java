package studywell.architecture;

import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAnyPackage;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideOutsideOfPackages;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static com.tngtech.archunit.library.dependencies.SlicesRuleDefinition.slices;
import static com.tngtech.archunit.library.modules.syntax.ModuleRuleDefinition.modules;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import org.junit.jupiter.api.Test;
import org.springframework.web.bind.annotation.RestController;

class ArchitectureTest {
    private static final JavaClasses PRODUCTION = new ClassFileImporter()
        .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
        .importPackages("studywell");

    @Test
    void featuresFollowTheModuleLayout() {
        classes()
            .that().resideInAPackage("studywell.*..")
            .and(resideOutsideOfPackages("studywell.bootstrap..", "studywell.shared.."))
            .should().resideInAnyPackage(
                "studywell.*.domain..",
                "studywell.*.application..",
                "studywell.*.infrastructure.."
            )
            .check(PRODUCTION);
        classes().that().areAnnotatedWith(RestController.class)
            .should().resideInAPackage("studywell.*.infrastructure.web..")
            .check(PRODUCTION);
    }

    @Test
    void modulesOnlyUsePublishedApisAndSharedTypes() {
        slices().matching("studywell.(*)..").should().beFreeOfCycles().check(PRODUCTION);
        modules().definedByPackages("studywell.(*)..")
            .should().onlyDependOnEachOtherThroughClassesThat()
            .resideInAnyPackage("studywell.*.application.api..", "studywell.shared..")
            .ignoreDependency(
                resideInAnyPackage("studywell.bootstrap.."),
                resideInAnyPackage("studywell.*.infrastructure..", "studywell.*.application..")
            )
            .check(PRODUCTION);
        noClasses().that().resideInAPackage("studywell.shared..")
            .should().dependOnClassesThat(
                resideInAnyPackage("studywell..")
                    .and(resideOutsideOfPackages("studywell.shared.."))
            )
            .check(PRODUCTION);
    }

    @Test
    void examModulesUseJpaInsteadOfJdbc() {
        noClasses().that()
            .resideInAnyPackage("studywell.uploads..", "studywell.practice..", "studywell.exams..")
            .should().dependOnClassesThat().resideInAnyPackage(
                "org.springframework.jdbc..",
                "java.sql..",
                "javax.sql.."
            )
            .check(PRODUCTION);
    }

    @Test
    void businessLogicDoesNotUseAdaptersOrTransportTypes() {
        noClasses().that().resideInAnyPackage("..domain..", "..application..")
            .should().dependOnClassesThat().resideInAnyPackage(
                "..infrastructure..",
                "org.springframework.http..",
                "org.springframework.web..",
                "org.springframework.security.core..",
                "org.springframework.security.authentication..",
                "org.springframework.jdbc..",
                "java.sql..",
                "jakarta.servlet.."
            )
            .check(PRODUCTION);
        noClasses().that().resideInAPackage("..domain..")
            .should().dependOnClassesThat().resideInAPackage("..application..")
            .check(PRODUCTION);
        noClasses().that().resideInAPackage("..infrastructure.web..")
            .should().dependOnClassesThat().resideInAnyPackage(
                "..application.service..",
                "..infrastructure.persistence.."
            )
            .check(PRODUCTION);
    }
}
