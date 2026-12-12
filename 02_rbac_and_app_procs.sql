/* =====================================================================
   TicketTide - Part 2: Role-Based Access Control (RBAC) + app procedures
   Run AFTER script.sql.  Safe to run more than once.

   RBAC is enforced on two levels:

   1) APPLICATION level (inside the data)
      Roles -> RolePermissions -> Permissions tables.
      Every stored procedure that changes data receives the acting
      @UserID and checks dbo.fn_UserHasPermission(@UserID, '<code>').
      So even if someone bypasses the web UI, the database itself refuses
      a Customer creating events or an Organizer processing refunds.

   2) DATABASE level (SQL Server security)
      The web app logs in as [tickettide_app], a member of the database
      role [tt_web_app]. That role may only EXECUTE procedures and SELECT
      from views. Direct SELECT/INSERT/UPDATE/DELETE on tables is DENIED.
      A second role [tt_reporting] is read-only on the reporting views.
   ===================================================================== */
USE [TicketTide];
GO
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_WARNINGS ON;
SET ANSI_PADDING ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET ARITHABORT ON;
GO

/* ---------------------------------------------------------------------
   1. RBAC tables
   --------------------------------------------------------------------- */
IF OBJECT_ID('dbo.Roles') IS NULL
CREATE TABLE dbo.Roles (
    RoleName    VARCHAR(20)  NOT NULL PRIMARY KEY,
    Description VARCHAR(200) NOT NULL
);
GO
IF OBJECT_ID('dbo.Permissions') IS NULL
CREATE TABLE dbo.Permissions (
    PermissionCode VARCHAR(50)  NOT NULL PRIMARY KEY,
    Description    VARCHAR(200) NOT NULL
);
GO
IF OBJECT_ID('dbo.RolePermissions') IS NULL
CREATE TABLE dbo.RolePermissions (
    RoleName       VARCHAR(20) NOT NULL REFERENCES dbo.Roles(RoleName),
    PermissionCode VARCHAR(50) NOT NULL REFERENCES dbo.Permissions(PermissionCode),
    CONSTRAINT PK_RolePermissions PRIMARY KEY (RoleName, PermissionCode)
);
GO

-- Roles
INSERT INTO dbo.Roles (RoleName, Description)
SELECT v.RoleName, v.Description
FROM (VALUES
    ('Customer',  'Browses events, books and pays for tickets, joins waitlists'),
    ('Organizer', 'Creates and manages own events, sees own sales'),
    ('Admin',     'Manages users, venues, refunds and sees all reports')
) v(RoleName, Description)
WHERE NOT EXISTS (SELECT 1 FROM dbo.Roles r WHERE r.RoleName = v.RoleName);
GO

-- Permissions
INSERT INTO dbo.Permissions (PermissionCode, Description)
SELECT v.Code, v.Description
FROM (VALUES
    ('event.view',         'View events and seat maps'),
    ('booking.create',     'Book seats for an event'),
    ('booking.cancel.own', 'Cancel own bookings'),
    ('booking.cancel.any', 'Cancel any booking'),
    ('payment.make',       'Pay for own bookings'),
    ('waitlist.join',      'Join an event waitlist'),
    ('event.create',       'Create events'),
    ('event.manage.own',   'Change status of own events'),
    ('event.manage.any',   'Change status of any event'),
    ('venue.manage',       'Add venues and seats'),
    ('user.manage',        'View users and change roles'),
    ('refund.process',     'Approve or reject refunds'),
    ('report.view.own',    'View sales of own events'),
    ('report.view.all',    'View all sales, bookings and payments')
) v(Code, Description)
WHERE NOT EXISTS (SELECT 1 FROM dbo.Permissions p WHERE p.PermissionCode = v.Code);
GO

-- Role -> Permission mapping
INSERT INTO dbo.RolePermissions (RoleName, PermissionCode)
SELECT v.RoleName, v.Code
FROM (VALUES
    ('Customer',  'event.view'),
    ('Customer',  'booking.create'),
    ('Customer',  'booking.cancel.own'),
    ('Customer',  'payment.make'),
    ('Customer',  'waitlist.join'),

    ('Organizer', 'event.view'),
    ('Organizer', 'event.create'),
    ('Organizer', 'event.manage.own'),
    ('Organizer', 'report.view.own'),

    ('Admin',     'event.view'),
    ('Admin',     'event.create'),
    ('Admin',     'event.manage.any'),
    ('Admin',     'booking.cancel.any'),
    ('Admin',     'venue.manage'),
    ('Admin',     'user.manage'),
    ('Admin',     'refund.process'),
    ('Admin',     'report.view.own'),
    ('Admin',     'report.view.all')
) v(RoleName, Code)
WHERE NOT EXISTS (SELECT 1 FROM dbo.RolePermissions rp
                  WHERE rp.RoleName = v.RoleName AND rp.PermissionCode = v.Code);
GO

-- Fix role spelling in existing data ('organizer' -> 'Organizer')
UPDATE u SET u.role = r.RoleName
FROM dbo.users u
JOIN dbo.Roles r ON u.role = r.RoleName          -- case-insensitive match
WHERE u.role COLLATE Latin1_General_CS_AS <> r.RoleName COLLATE Latin1_General_CS_AS;
GO

-- users.role must be a real role
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_users_Roles')
    ALTER TABLE dbo.users WITH CHECK
        ADD CONSTRAINT FK_users_Roles FOREIGN KEY (role) REFERENCES dbo.Roles(RoleName);
GO

/* Demo data: the original rows stored plain text "demo_hash_x".
   Replace them with real bcrypt hashes so the web app can log in.
   Demo password for every existing user:  password123              */
UPDATE dbo.users
SET PasswordHash = '$2b$10$G6sXA.Jt3Z0KudPp8hMt2OTFl.Q6w1y53Ak.xx6TLdnda1TToQZUe'
WHERE PasswordHash IN ('demo_hash_1', 'demo_hash_2', 'demo_hash_3', 'demo_password');
GO

-- There was no Admin yet. Demo admin: admin@tickettide.com / admin123
IF NOT EXISTS (SELECT 1 FROM dbo.users WHERE Email = 'admin@tickettide.com')
    INSERT INTO dbo.users (FullName, Email, PasswordHash, role)
    VALUES ('System Admin', 'admin@tickettide.com',
            '$2b$10$7m2stQYgKB0Qs8HrDkRkU.w4VpeuLS8UgPe6PTsx.UUEr3j0PbvNi', 'Admin');
GO

/* ---------------------------------------------------------------------
   2. Permission check function
   --------------------------------------------------------------------- */
CREATE OR ALTER FUNCTION dbo.fn_UserHasPermission (@UserID INT, @PermissionCode VARCHAR(50))
RETURNS BIT
AS
BEGIN
    IF EXISTS (
        SELECT 1
        FROM dbo.users u
        JOIN dbo.RolePermissions rp ON rp.RoleName = u.role
        WHERE u.userID = @UserID
          AND rp.PermissionCode = @PermissionCode
    )
        RETURN 1;
    RETURN 0;
END;
GO

/* ---------------------------------------------------------------------
   3. Views used by the web app (the app never reads tables directly)
   --------------------------------------------------------------------- */

-- Same as before + OrganizerID / VenueID columns
CREATE OR ALTER VIEW dbo.vw_EventDetails
AS
SELECT
    e.EventID,
    e.EventName,
    e.Description,
    e.EventDate,
    e.Status      AS EventStatus,
    e.OrganizerID,
    u.FullName    AS OrganizerName,
    e.VenueID,
    v.venueName   AS VenueName,
    v.address     AS VenueAddress,
    v.capacity    AS Capacity,
    (SELECT COUNT(*) FROM dbo.EventSeats es
      WHERE es.EventID = e.EventID AND es.SaleStatus = 'Available') AS AvailableSeats,
    (SELECT MIN(es.Price) FROM dbo.EventSeats es WHERE es.EventID = e.EventID) AS MinPrice
FROM dbo.Events e
JOIN dbo.users  u ON e.OrganizerID = u.userID
JOIN dbo.venues v ON e.VenueID = v.venueID;
GO

-- Every seat of an event with its status (seat map)
CREATE OR ALTER VIEW dbo.vw_EventSeatMap
AS
SELECT
    es.EventSeatID,
    es.EventID,
    s.seatID,
    s.RowLabel,
    s.SeatNumber,
    s.SeatType,
    es.Price,
    es.SaleStatus
FROM dbo.EventSeats es
JOIN dbo.seats s ON es.SeatID = s.seatID;
GO

-- Same as before + OrganizerID, date, status, seats sold
CREATE OR ALTER VIEW dbo.vw_EventRevenue
AS
WITH BookingEvents AS
(
    SELECT DISTINCT BS.BookingID, ES.EventID
    FROM dbo.BookingSeats BS
    JOIN dbo.EventSeats ES ON BS.EventSeatID = ES.EventSeatID
),
SuccessfulPayments AS
(
    SELECT BookingID, SUM(Amount) AS TotalRevenue
    FROM dbo.Payments
    WHERE PaymentStatus = 'Successful'
    GROUP BY BookingID
)
SELECT
    E.EventID,
    E.EventName,
    E.EventDate,
    E.Status AS EventStatus,
    E.OrganizerID,
    U.FullName AS OrganizerName,
    (SELECT COUNT(*) FROM dbo.EventSeats es WHERE es.EventID = E.EventID) AS TotalSeats,
    (SELECT COUNT(*) FROM dbo.BookingSeats bs
       JOIN dbo.EventSeats es ON bs.EventSeatID = es.EventSeatID
      WHERE es.EventID = E.EventID AND bs.SeatStatus = 'Booked') AS SeatsSold,
    COUNT(DISTINCT BE.BookingID) AS TotalBookings,
    COALESCE(SUM(SP.TotalRevenue), 0) AS TotalRevenue
FROM dbo.Events E
JOIN dbo.users U ON E.OrganizerID = U.userID
LEFT JOIN BookingEvents BE ON E.EventID = BE.EventID
LEFT JOIN SuccessfulPayments SP ON BE.BookingID = SP.BookingID
GROUP BY E.EventID, E.EventName, E.EventDate, E.Status, E.OrganizerID, U.FullName;
GO

-- One row per booking (for "My bookings" and admin lists)
CREATE OR ALTER VIEW dbo.vw_BookingSummary
AS
SELECT
    b.BookingID,
    b.UserID,
    u.FullName AS CustomerName,
    u.Email,
    b.BookingDate,
    b.TotalAmount,
    b.Status AS BookingStatus,
    MAX(e.EventID)   AS EventID,
    MAX(e.EventName) AS EventName,
    MAX(e.EventDate) AS EventDate,
    STRING_AGG(CASE WHEN bs.SeatStatus IN ('Held', 'Booked')
                      OR b.Status IN ('Cancelled', 'Expired')
                    THEN CONCAT(s.RowLabel, s.SeatNumber) END, ', ') AS Seats,
    (SELECT COALESCE(SUM(p.Amount), 0) FROM dbo.Payments p
      WHERE p.BookingID = b.BookingID AND p.PaymentStatus = 'Successful') AS PaidAmount
FROM dbo.Bookings b
JOIN dbo.users u ON b.UserID = u.userID
LEFT JOIN dbo.BookingSeats bs ON b.BookingID = bs.BookingID
LEFT JOIN dbo.EventSeats es   ON bs.EventSeatID = es.EventSeatID
LEFT JOIN dbo.Events e        ON es.EventID = e.EventID
LEFT JOIN dbo.seats s         ON es.SeatID = s.seatID
GROUP BY b.BookingID, b.UserID, u.FullName, u.Email, b.BookingDate, b.TotalAmount, b.Status;
GO

-- Users without password hashes
CREATE OR ALTER VIEW dbo.vw_UserList
AS
SELECT userID, FullName, Email, role AS Role, createdAt
FROM dbo.users;
GO

CREATE OR ALTER VIEW dbo.vw_VenueList
AS
SELECT
    v.venueID,
    v.venueName,
    v.address,
    v.capacity,
    (SELECT COUNT(*) FROM dbo.seats s WHERE s.venueID = v.venueID) AS SeatCount
FROM dbo.venues v;
GO

CREATE OR ALTER VIEW dbo.vw_RefundDetails
AS
SELECT
    r.RefundID,
    r.PaymentID,
    p.BookingID,
    u.FullName AS CustomerName,
    u.Email,
    p.Amount   AS PaymentAmount,
    p.PaymentStatus,
    r.RefundAmount,
    r.RefundDate,
    r.RefundStatus
FROM dbo.Refunds r
JOIN dbo.Payments p ON r.PaymentID = p.PaymentID
JOIN dbo.Bookings b ON p.BookingID = b.BookingID
JOIN dbo.users u    ON b.UserID = u.userID;
GO

CREATE OR ALTER VIEW dbo.vw_WaitlistDetails
AS
SELECT
    w.WaitlistID,
    w.EventID,
    e.EventName,
    w.UserID,
    u.FullName,
    w.QueuePosition,
    w.Waitlist_Status,
    w.JoinedAt
FROM dbo.Waitlists w
JOIN dbo.Events e ON w.EventID = e.EventID
JOIN dbo.users u  ON w.UserID = u.userID;
GO

CREATE OR ALTER VIEW dbo.vw_RolePermissions
AS
SELECT r.RoleName, p.PermissionCode, p.Description
FROM dbo.RolePermissions rp
JOIN dbo.Roles r       ON rp.RoleName = r.RoleName
JOIN dbo.Permissions p ON rp.PermissionCode = p.PermissionCode;
GO

/* ---------------------------------------------------------------------
   4. Stored procedures
   --------------------------------------------------------------------- */

-- Registration: Admin accounts can only be created by an existing Admin
CREATE OR ALTER PROCEDURE dbo.sp_RegisterUser
    @FullName        VARCHAR(100),
    @Email           VARCHAR(150),
    @PasswordHash    VARCHAR(255),
    @Role            VARCHAR(20),
    @NewUserID       INT OUTPUT,
    @CreatedByUserID INT = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF EXISTS (SELECT 1 FROM dbo.users WHERE Email = @Email)
        THROW 50001, 'Email is already registered.', 1;

    IF NOT EXISTS (SELECT 1 FROM dbo.Roles WHERE RoleName = @Role)
        THROW 50002, 'Invalid user role.', 1;

    IF @Role = 'Admin' AND dbo.fn_UserHasPermission(@CreatedByUserID, 'user.manage') = 0
        THROW 50003, 'Only an Admin can create another Admin account.', 1;

    INSERT INTO dbo.users (FullName, Email, PasswordHash, role)
    VALUES (@FullName, @Email, @PasswordHash, @Role);

    SET @NewUserID = SCOPE_IDENTITY();
END;
GO

-- Login: return the stored hash, the app compares it with bcrypt
CREATE OR ALTER PROCEDURE dbo.sp_GetLoginInfo
    @Email VARCHAR(150)
AS
BEGIN
    SET NOCOUNT ON;
    SELECT userID, FullName, Email, PasswordHash, role AS Role
    FROM dbo.users
    WHERE Email = @Email;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_GetUserPermissions
    @UserID INT
AS
BEGIN
    SET NOCOUNT ON;
    SELECT rp.PermissionCode
    FROM dbo.users u
    JOIN dbo.RolePermissions rp ON rp.RoleName = u.role
    WHERE u.userID = @UserID;
END;
GO

-- Original booking procedure, now permission-based and it marks the
-- held seats 'Unavailable' so nobody else can pick them.
CREATE OR ALTER PROCEDURE dbo.sp_CreateBooking
    @UserID INT,
    @EventID INT,
    @SelectedSeats dbo.EventSeatIDList READONLY,
    @BookingID INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @SeatCount INT;
        DECLARE @ValidSeatCount INT;
        DECLARE @TotalAmount DECIMAL(10,2);

        -- 1. RBAC: only roles with booking.create may book
        IF dbo.fn_UserHasPermission(@UserID, 'booking.create') = 0
            THROW 50010, 'Only customer accounts can book tickets.', 1;

        -- 2. Event must be open for booking
        IF NOT EXISTS (SELECT 1 FROM dbo.Events
                       WHERE EventID = @EventID AND Status = 'Upcoming' AND EventDate > GETDATE())
            THROW 50011, 'Event is not available for booking.', 1;

        -- 3. At least one seat
        SELECT @SeatCount = COUNT(*) FROM @SelectedSeats;
        IF @SeatCount = 0
            THROW 50012, 'Please select at least one seat.', 1;

        -- 4. Lock the seats and check they are still available
        SELECT @ValidSeatCount = COUNT(*)
        FROM dbo.EventSeats ES WITH (UPDLOCK, HOLDLOCK)
        JOIN @SelectedSeats S ON ES.EventSeatID = S.EventSeatID
        WHERE ES.EventID = @EventID
          AND ES.SaleStatus = 'Available';

        IF @ValidSeatCount <> @SeatCount
            THROW 50013, 'One or more seats are unavailable or invalid.', 1;

        -- 5. Total
        SELECT @TotalAmount = SUM(ES.Price)
        FROM dbo.EventSeats ES
        JOIN @SelectedSeats S ON ES.EventSeatID = S.EventSeatID
        WHERE ES.EventID = @EventID;

        -- 6. Booking
        INSERT INTO dbo.Bookings (UserID, TotalAmount, Status)
        VALUES (@UserID, @TotalAmount, 'Pending');
        SET @BookingID = SCOPE_IDENTITY();

        -- 7. Hold the seats
        INSERT INTO dbo.BookingSeats (BookingID, EventSeatID, SeatPrice, SeatStatus)
        SELECT @BookingID, ES.EventSeatID, ES.Price, 'Held'
        FROM dbo.EventSeats ES
        JOIN @SelectedSeats S ON ES.EventSeatID = S.EventSeatID
        WHERE ES.EventID = @EventID;

        UPDATE ES SET SaleStatus = 'Unavailable'
        FROM dbo.EventSeats ES
        JOIN @SelectedSeats S ON ES.EventSeatID = S.EventSeatID;

        COMMIT TRANSACTION;

        SELECT @BookingID AS BookingID, @TotalAmount AS TotalAmount,
               'Pending' AS BookingStatus, 'Seats reserved successfully.' AS Message;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- Wrapper so the web app can pass seat ids as text: '1,3,4'
CREATE OR ALTER PROCEDURE dbo.sp_CreateBookingFromList
    @UserID INT,
    @EventID INT,
    @SeatIDs VARCHAR(MAX),
    @BookingID INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Seats dbo.EventSeatIDList;

    INSERT INTO @Seats (EventSeatID)
    SELECT DISTINCT TRY_CAST(value AS INT)
    FROM STRING_SPLIT(@SeatIDs, ',')
    WHERE TRY_CAST(value AS INT) IS NOT NULL;

    EXEC dbo.sp_CreateBooking @UserID, @EventID, @Seats, @BookingID OUTPUT;
END;
GO

-- Pay for a pending booking (simulated payment, no real gateway)
CREATE OR ALTER PROCEDURE dbo.sp_MakePayment
    @UserID INT,
    @BookingID INT,
    @PaymentMethod VARCHAR(30)
AS
BEGIN
    SET NOCOUNT ON;
    BEGIN TRY
        BEGIN TRANSACTION;

        IF dbo.fn_UserHasPermission(@UserID, 'payment.make') = 0
            THROW 50020, 'You are not allowed to make payments.', 1;

        IF @PaymentMethod NOT IN ('Card', 'Cash', 'Bank Transfer', 'Mobile Wallet')
            THROW 50021, 'Invalid payment method.', 1;

        DECLARE @Amount DECIMAL(10,2), @Status VARCHAR(20), @Owner INT;
        SELECT @Amount = TotalAmount, @Status = Status, @Owner = UserID
        FROM dbo.Bookings WITH (UPDLOCK)
        WHERE BookingID = @BookingID;

        IF @Owner IS NULL OR @Owner <> @UserID
            THROW 50022, 'Booking not found.', 1;
        IF @Status <> 'Pending'
            THROW 50023, 'Only pending bookings can be paid.', 1;

        INSERT INTO dbo.Payments (BookingID, Amount, PaymentMethod, PaymentStatus)
        VALUES (@BookingID, @Amount, @PaymentMethod, 'Successful');

        UPDATE dbo.Bookings SET Status = 'Confirmed' WHERE BookingID = @BookingID;
        UPDATE dbo.BookingSeats SET SeatStatus = 'Booked'
        WHERE BookingID = @BookingID AND SeatStatus = 'Held';

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- Cancel a booking: owner (Customer) or Admin. Paid bookings get a
-- pending refund. Freed seats are offered to the first waitlisted user.
CREATE OR ALTER PROCEDURE dbo.sp_CancelBooking
    @UserID INT,
    @BookingID INT
AS
BEGIN
    SET NOCOUNT ON;
    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @Owner INT, @Status VARCHAR(20), @EventID INT;
        SELECT @Owner = UserID, @Status = Status
        FROM dbo.Bookings WITH (UPDLOCK)
        WHERE BookingID = @BookingID;

        IF @Owner IS NULL
            THROW 50030, 'Booking not found.', 1;

        IF NOT (dbo.fn_UserHasPermission(@UserID, 'booking.cancel.any') = 1
             OR (@Owner = @UserID AND dbo.fn_UserHasPermission(@UserID, 'booking.cancel.own') = 1))
            THROW 50031, 'You are not allowed to cancel this booking.', 1;

        IF @Status NOT IN ('Pending', 'Confirmed')
            THROW 50032, 'This booking is already closed.', 1;

        SELECT TOP 1 @EventID = es.EventID
        FROM dbo.BookingSeats bs JOIN dbo.EventSeats es ON bs.EventSeatID = es.EventSeatID
        WHERE bs.BookingID = @BookingID;

        -- free the seats
        UPDATE es SET SaleStatus = 'Available'
        FROM dbo.EventSeats es
        JOIN dbo.BookingSeats bs ON bs.EventSeatID = es.EventSeatID
        WHERE bs.BookingID = @BookingID AND bs.SeatStatus IN ('Held', 'Booked');

        UPDATE dbo.BookingSeats SET SeatStatus = 'Cancelled'
        WHERE BookingID = @BookingID AND SeatStatus IN ('Held', 'Booked');

        UPDATE dbo.Bookings SET Status = 'Cancelled' WHERE BookingID = @BookingID;

        -- refund request for successful payments
        INSERT INTO dbo.Refunds (PaymentID, RefundAmount, RefundStatus)
        SELECT p.PaymentID, p.Amount, 'Pending'
        FROM dbo.Payments p
        WHERE p.BookingID = @BookingID AND p.PaymentStatus = 'Successful'
          AND NOT EXISTS (SELECT 1 FROM dbo.Refunds r WHERE r.PaymentID = p.PaymentID);

        -- offer the freed seats to the next person on the waitlist
        UPDATE TOP (1) w SET Waitlist_Status = 'Offered'
        FROM dbo.Waitlists w
        WHERE w.EventID = @EventID AND w.Waitlist_Status = 'Waiting'
          AND w.QueuePosition = (SELECT MIN(QueuePosition) FROM dbo.Waitlists
                                 WHERE EventID = @EventID AND Waitlist_Status = 'Waiting');

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_JoinWaitlist
    @UserID INT,
    @EventID INT
AS
BEGIN
    SET NOCOUNT ON;
    BEGIN TRY
        BEGIN TRANSACTION;

        IF dbo.fn_UserHasPermission(@UserID, 'waitlist.join') = 0
            THROW 50040, 'Only customers can join a waitlist.', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.Events
                       WHERE EventID = @EventID AND Status = 'Upcoming' AND EventDate > GETDATE())
            THROW 50041, 'Event is not open.', 1;

        IF EXISTS (SELECT 1 FROM dbo.Waitlists WHERE EventID = @EventID AND UserID = @UserID)
            THROW 50042, 'You are already on the waitlist for this event.', 1;

        DECLARE @Pos INT;
        SELECT @Pos = ISNULL(MAX(QueuePosition), 0) + 1
        FROM dbo.Waitlists WITH (UPDLOCK, HOLDLOCK)
        WHERE EventID = @EventID;

        INSERT INTO dbo.Waitlists (EventID, UserID, QueuePosition)
        VALUES (@EventID, @UserID, @Pos);

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- Organizer/Admin: create event and generate its seats from the venue
CREATE OR ALTER PROCEDURE dbo.sp_CreateEvent
    @UserID INT,
    @VenueID INT,
    @EventName VARCHAR(150),
    @Description VARCHAR(500),
    @EventDate DATETIME2,
    @RegularPrice DECIMAL(10,2),
    @VipPrice DECIMAL(10,2),
    @NewEventID INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    BEGIN TRY
        BEGIN TRANSACTION;

        IF dbo.fn_UserHasPermission(@UserID, 'event.create') = 0
            THROW 50050, 'You are not allowed to create events.', 1;

        IF @EventDate <= GETDATE()
            THROW 50051, 'Event date must be in the future.', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.seats WHERE venueID = @VenueID)
            THROW 50052, 'This venue has no seats yet. Ask an admin to add seats.', 1;

        IF @RegularPrice < 0 OR @VipPrice < 0
            THROW 50053, 'Prices cannot be negative.', 1;

        INSERT INTO dbo.Events (OrganizerID, VenueID, EventName, Description, EventDate, Status)
        VALUES (@UserID, @VenueID, @EventName, @Description, @EventDate, 'Upcoming');
        SET @NewEventID = SCOPE_IDENTITY();

        INSERT INTO dbo.EventSeats (EventID, SeatID, Price, SaleStatus)
        SELECT @NewEventID, s.seatID,
               CASE WHEN s.SeatType = 'VIP' THEN @VipPrice ELSE @RegularPrice END,
               'Available'
        FROM dbo.seats s
        WHERE s.venueID = @VenueID;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- Organizer (own events) or Admin (any event) changes the status.
-- Cancelling an event cancels its bookings and creates pending refunds.
CREATE OR ALTER PROCEDURE dbo.sp_UpdateEventStatus
    @UserID INT,
    @EventID INT,
    @NewStatus VARCHAR(20)
AS
BEGIN
    SET NOCOUNT ON;
    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @Organizer INT, @OldStatus VARCHAR(20);
        SELECT @Organizer = OrganizerID, @OldStatus = Status
        FROM dbo.Events WITH (UPDLOCK)
        WHERE EventID = @EventID;

        IF @Organizer IS NULL
            THROW 50060, 'Event not found.', 1;

        IF NOT (dbo.fn_UserHasPermission(@UserID, 'event.manage.any') = 1
             OR (@Organizer = @UserID AND dbo.fn_UserHasPermission(@UserID, 'event.manage.own') = 1))
            THROW 50061, 'You are not allowed to manage this event.', 1;

        IF @NewStatus NOT IN ('Upcoming', 'Ongoing', 'Completed', 'Cancelled')
            THROW 50062, 'Invalid event status.', 1;

        IF @OldStatus = 'Cancelled'
            THROW 50063, 'A cancelled event cannot be changed.', 1;

        UPDATE dbo.Events SET Status = @NewStatus WHERE EventID = @EventID;

        IF @NewStatus = 'Cancelled'
        BEGIN
            DECLARE @B TABLE (BookingID INT PRIMARY KEY);
            INSERT INTO @B (BookingID)
            SELECT DISTINCT b.BookingID
            FROM dbo.Bookings b
            JOIN dbo.BookingSeats bs ON bs.BookingID = b.BookingID
            JOIN dbo.EventSeats es   ON es.EventSeatID = bs.EventSeatID
            WHERE es.EventID = @EventID AND b.Status IN ('Pending', 'Confirmed');

            UPDATE dbo.BookingSeats SET SeatStatus = 'Cancelled'
            WHERE BookingID IN (SELECT BookingID FROM @B) AND SeatStatus IN ('Held', 'Booked');

            UPDATE dbo.Bookings SET Status = 'Cancelled'
            WHERE BookingID IN (SELECT BookingID FROM @B);

            INSERT INTO dbo.Refunds (PaymentID, RefundAmount, RefundStatus)
            SELECT p.PaymentID, p.Amount, 'Pending'
            FROM dbo.Payments p
            WHERE p.BookingID IN (SELECT BookingID FROM @B)
              AND p.PaymentStatus = 'Successful'
              AND NOT EXISTS (SELECT 1 FROM dbo.Refunds r WHERE r.PaymentID = p.PaymentID);

            UPDATE dbo.EventSeats SET SaleStatus = 'Unavailable' WHERE EventID = @EventID;

            UPDATE dbo.Waitlists SET Waitlist_Status = 'Cancelled'
            WHERE EventID = @EventID AND Waitlist_Status IN ('Waiting', 'Offered');
        END;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- Admin: approve / reject a refund
CREATE OR ALTER PROCEDURE dbo.sp_ProcessRefund
    @UserID INT,
    @RefundID INT,
    @Approve BIT
AS
BEGIN
    SET NOCOUNT ON;
    BEGIN TRY
        BEGIN TRANSACTION;

        IF dbo.fn_UserHasPermission(@UserID, 'refund.process') = 0
            THROW 50070, 'Only admins can process refunds.', 1;

        DECLARE @PaymentID INT, @RefundAmount DECIMAL(10,2), @Status VARCHAR(20), @PayAmount DECIMAL(10,2);
        SELECT @PaymentID = r.PaymentID, @RefundAmount = r.RefundAmount,
               @Status = r.RefundStatus, @PayAmount = p.Amount
        FROM dbo.Refunds r WITH (UPDLOCK)
        JOIN dbo.Payments p ON p.PaymentID = r.PaymentID
        WHERE r.RefundID = @RefundID;

        IF @PaymentID IS NULL
            THROW 50071, 'Refund not found.', 1;
        IF @Status <> 'Pending'
            THROW 50072, 'Refund was already processed.', 1;

        IF @Approve = 1
        BEGIN
            UPDATE dbo.Refunds SET RefundStatus = 'Processed', RefundDate = GETDATE()
            WHERE RefundID = @RefundID;
            UPDATE dbo.Payments
            SET PaymentStatus = CASE WHEN @RefundAmount >= @PayAmount THEN 'Refunded'
                                     ELSE 'PartiallyRefunded' END
            WHERE PaymentID = @PaymentID;
        END
        ELSE
            UPDATE dbo.Refunds SET RefundStatus = 'Rejected', RefundDate = GETDATE()
            WHERE RefundID = @RefundID;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- Admin: add venue
CREATE OR ALTER PROCEDURE dbo.sp_AddVenue
    @UserID INT,
    @VenueName VARCHAR(150),
    @Address VARCHAR(250),
    @Capacity INT,
    @NewVenueID INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    IF dbo.fn_UserHasPermission(@UserID, 'venue.manage') = 0
        THROW 50080, 'Only admins can manage venues.', 1;
    IF @Capacity <= 0
        THROW 50081, 'Capacity must be greater than zero.', 1;

    INSERT INTO dbo.venues (venueName, address, capacity)
    VALUES (@VenueName, @Address, @Capacity);
    SET @NewVenueID = SCOPE_IDENTITY();
END;
GO

-- Admin: add a row of seats to a venue (e.g. row B, 10 seats, Regular)
CREATE OR ALTER PROCEDURE dbo.sp_AddSeatRow
    @UserID INT,
    @VenueID INT,
    @RowLabel VARCHAR(10),
    @SeatCount INT,
    @SeatType VARCHAR(30)
AS
BEGIN
    SET NOCOUNT ON;
    IF dbo.fn_UserHasPermission(@UserID, 'venue.manage') = 0
        THROW 50080, 'Only admins can manage venues.', 1;
    IF @SeatCount < 1 OR @SeatCount > 100
        THROW 50082, 'Seat count must be between 1 and 100.', 1;
    IF @SeatType NOT IN ('Regular', 'VIP')
        THROW 50083, 'Seat type must be Regular or VIP.', 1;

    DECLARE @Capacity INT, @Existing INT, @Start INT;
    SELECT @Capacity = capacity FROM dbo.venues WHERE venueID = @VenueID;
    IF @Capacity IS NULL
        THROW 50084, 'Venue not found.', 1;

    SELECT @Existing = COUNT(*) FROM dbo.seats WHERE venueID = @VenueID;
    IF @Existing + @SeatCount > @Capacity
        THROW 50085, 'Not enough capacity left in this venue.', 1;

    SELECT @Start = ISNULL(MAX(SeatNumber), 0)
    FROM dbo.seats WHERE venueID = @VenueID AND RowLabel = @RowLabel;

    ;WITH n AS (
        SELECT 1 AS k
        UNION ALL
        SELECT k + 1 FROM n WHERE k < @SeatCount
    )
    INSERT INTO dbo.seats (venueID, RowLabel, SeatNumber, SeatType)
    SELECT @VenueID, @RowLabel, @Start + k, @SeatType
    FROM n
    OPTION (MAXRECURSION 100);
END;
GO

-- Admin: change a user's role
CREATE OR ALTER PROCEDURE dbo.sp_ChangeUserRole
    @UserID INT,
    @TargetUserID INT,
    @NewRole VARCHAR(20)
AS
BEGIN
    SET NOCOUNT ON;
    IF dbo.fn_UserHasPermission(@UserID, 'user.manage') = 0
        THROW 50090, 'Only admins can change roles.', 1;
    IF @UserID = @TargetUserID
        THROW 50091, 'You cannot change your own role.', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.Roles WHERE RoleName = @NewRole)
        THROW 50092, 'Invalid role.', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.users WHERE userID = @TargetUserID)
        THROW 50093, 'User not found.', 1;

    UPDATE dbo.users SET role = @NewRole WHERE userID = @TargetUserID;
END;
GO

/* ---------------------------------------------------------------------
   5. DATABASE-level security: login, user, roles, GRANT / DENY
   CHANGE THE PASSWORD below (and in web/.env) for anything but a demo.
   --------------------------------------------------------------------- */
IF NOT EXISTS (SELECT 1 FROM sys.server_principals WHERE name = 'tickettide_app')
    CREATE LOGIN tickettide_app WITH PASSWORD = 'TicketTide#App2026',
        DEFAULT_DATABASE = TicketTide, CHECK_POLICY = ON;
GO
IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = 'tickettide_app')
    CREATE USER tickettide_app FOR LOGIN tickettide_app;
GO
IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = 'tt_web_app' AND type = 'R')
    CREATE ROLE tt_web_app;
GO
IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = 'tt_reporting' AND type = 'R')
    CREATE ROLE tt_reporting;
GO
ALTER ROLE tt_web_app ADD MEMBER tickettide_app;
GO

-- Web app: only procedures + views
GRANT EXECUTE ON TYPE::dbo.EventSeatIDList TO tt_web_app;
GRANT EXECUTE ON dbo.sp_RegisterUser          TO tt_web_app;
GRANT EXECUTE ON dbo.sp_GetLoginInfo          TO tt_web_app;
GRANT EXECUTE ON dbo.sp_GetUserPermissions    TO tt_web_app;
GRANT EXECUTE ON dbo.sp_CreateBooking         TO tt_web_app;
GRANT EXECUTE ON dbo.sp_CreateBookingFromList TO tt_web_app;
GRANT EXECUTE ON dbo.sp_MakePayment           TO tt_web_app;
GRANT EXECUTE ON dbo.sp_CancelBooking         TO tt_web_app;
GRANT EXECUTE ON dbo.sp_JoinWaitlist          TO tt_web_app;
GRANT EXECUTE ON dbo.sp_CreateEvent           TO tt_web_app;
GRANT EXECUTE ON dbo.sp_UpdateEventStatus     TO tt_web_app;
GRANT EXECUTE ON dbo.sp_ProcessRefund         TO tt_web_app;
GRANT EXECUTE ON dbo.sp_AddVenue              TO tt_web_app;
GRANT EXECUTE ON dbo.sp_AddSeatRow            TO tt_web_app;
GRANT EXECUTE ON dbo.sp_ChangeUserRole        TO tt_web_app;

GRANT SELECT ON dbo.vw_EventDetails    TO tt_web_app;
GRANT SELECT ON dbo.vw_AvailableSeats  TO tt_web_app;
GRANT SELECT ON dbo.vw_EventSeatMap    TO tt_web_app;
GRANT SELECT ON dbo.vw_EventRevenue    TO tt_web_app;
GRANT SELECT ON dbo.vw_BookingDetails  TO tt_web_app;
GRANT SELECT ON dbo.vw_BookingSummary  TO tt_web_app;
GRANT SELECT ON dbo.vw_PaymentDetails  TO tt_web_app;
GRANT SELECT ON dbo.vw_UserList        TO tt_web_app;
GRANT SELECT ON dbo.vw_VenueList       TO tt_web_app;
GRANT SELECT ON dbo.vw_RefundDetails   TO tt_web_app;
GRANT SELECT ON dbo.vw_WaitlistDetails TO tt_web_app;
GRANT SELECT ON dbo.vw_RolePermissions TO tt_web_app;

-- Reporting role: read-only reports
GRANT SELECT ON dbo.vw_EventDetails   TO tt_reporting;
GRANT SELECT ON dbo.vw_EventRevenue   TO tt_reporting;
GRANT SELECT ON dbo.vw_BookingDetails TO tt_reporting;
GRANT SELECT ON dbo.vw_PaymentDetails TO tt_reporting;
GO

-- No direct table access for either role (views/procs still work
-- through ownership chaining because everything is owned by dbo)
DECLARE @sql NVARCHAR(MAX) = N'';
SELECT @sql += N'DENY SELECT, INSERT, UPDATE, DELETE ON dbo.' + QUOTENAME(name)
             + N' TO tt_web_app; DENY SELECT, INSERT, UPDATE, DELETE ON dbo.'
             + QUOTENAME(name) + N' TO tt_reporting; '
FROM sys.tables WHERE schema_id = SCHEMA_ID('dbo');
EXEC sp_executesql @sql;
GO

PRINT 'TicketTide RBAC installed.';
GO
