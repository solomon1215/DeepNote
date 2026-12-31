package com.deepnote.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class TrashCleanupSchedulerTest {

    @Mock private TrashCleanupService cleanupService;
    @Mock private DataSource dataSource;
    @Mock private Connection connection;
    @Mock private PreparedStatement getStmt;
    @Mock private PreparedStatement releaseStmt;
    @Mock private ResultSet lockRs;

    @Test
    void disabled_skipsWithoutOpeningConnection() {
        new TrashCleanupScheduler(cleanupService, dataSource, false).runScheduled();
        verifyNoInteractions(dataSource, cleanupService);
    }

    @Test
    void lockAcquired_runsCleanupAndReleasesOnSameConnection() throws Exception {
        when(dataSource.getConnection()).thenReturn(connection);
        when(connection.prepareStatement("SELECT GET_LOCK(?, 0)")).thenReturn(getStmt);
        when(connection.prepareStatement("SELECT RELEASE_LOCK(?)")).thenReturn(releaseStmt);
        when(getStmt.executeQuery()).thenReturn(lockRs);
        when(releaseStmt.executeQuery()).thenReturn(lockRs);
        when(lockRs.next()).thenReturn(true);
        when(lockRs.getInt(1)).thenReturn(1);

        new TrashCleanupScheduler(cleanupService, dataSource, true).runScheduled();

        verify(cleanupService).cleanupExpired(null);
        verify(releaseStmt).executeQuery();
    }

    @Test
    void lockHeldByOtherInstance_skipsCleanup() throws Exception {
        when(dataSource.getConnection()).thenReturn(connection);
        when(connection.prepareStatement("SELECT GET_LOCK(?, 0)")).thenReturn(getStmt);
        when(getStmt.executeQuery()).thenReturn(lockRs);
        when(lockRs.next()).thenReturn(true);
        when(lockRs.getInt(1)).thenReturn(0);

        new TrashCleanupScheduler(cleanupService, dataSource, true).runScheduled();

        verifyNoInteractions(cleanupService);
    }
}
