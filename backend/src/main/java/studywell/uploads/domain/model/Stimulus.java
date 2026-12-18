package studywell.uploads.domain.model;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@Entity
@Table(name = "stimuli")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@AllArgsConstructor
public class Stimulus {
    @Id
    private String id;
    private String uploadId;
    private int position;
    private String kind;
    private String title;
    private String content;
    private String sourceRefJson;
}
