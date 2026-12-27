using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Markup;
using System.Windows.Media.Animation;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using Forms = System.Windows.Forms;

// NSIS owns the installation, registry and shortcuts. This process draws one
// window from its embedded resources and only talks to its parent setup.
internal sealed class Setup
{
    const int Cancel = 1, Elevate = 20, Open = 21, Fallback = 90;
    readonly string root = AppDomain.CurrentDomain.BaseDirectory;
    readonly Window window;
    readonly Process parent;
    readonly string folderName, executable;
    readonly long bytes;
    readonly DispatcherTimer timer = new DispatcherTimer();
    int result = Cancel;
    bool installing, complete;

    T Get<T>(string name) where T : FrameworkElement { return (T)window.FindName(name); }
    Button Button(string name) { return Get<Button>(name); }
    string Local(string name) { return Path.Combine(root, name); }
    void Exit(int code) { result = code; window.Close(); }

    [STAThread]
    static int Main(string[] args)
    {
        if (args.Length != 7) return Fallback;
        try {
            var setup = new Setup(args);
            setup.window.ShowDialog();
            return setup.result;
        } catch (Exception ex) {
            Trace.WriteLine(ex);
            return Fallback;
        }
    }

    Setup(string[] args)
    {
        parent = Process.GetProcessById(int.Parse(args[0]));
        string initial = File.ReadAllText(Local("initial.txt"), System.Text.Encoding.Unicode);
        folderName = args[4];
        executable = args[5];
        bytes = long.Parse(args[6]) * 1024;
        var assembly = Assembly.GetExecutingAssembly();
        using (var layout = assembly.GetManifestResourceStream("layout"))
            window = (Window)XamlReader.Load(layout);
        using (var image = assembly.GetManifestResourceStream("banner"))
            Get<Image>("Artwork").Source = BitmapFrame.Create(image, BitmapCreateOptions.None, BitmapCacheOption.OnLoad);

        var work = SystemParameters.WorkArea;
        double scale = Math.Min(1, Math.Min((work.Height - 12) / window.Height, (work.Width - 12) / window.Width));
        window.Width *= scale;
        window.Height *= scale;
        Get<TextBlock>("Version").Text = "Версия " + args[1];
        var folder = Get<TextBox>("Folder");
        folder.Text = initial;
        folder.ToolTip = initial;
        folder.Loaded += delegate { folder.CaretIndex = folder.Text.Length; };
        Get<CheckBox>("Desktop").IsChecked = args[3] != "true";
        if (args[2] == "user") {
            Button("Scope").Content = "Для всех пользователей…";
            Button("Scope").ToolTip = "Открыть установку с правами администратора";
            Button("Scope").Click += delegate { Exit(Elevate); };
        } else {
            Button("Scope").Content = args[2] == "all" ? "Для всех пользователей" : "Только для меня";
            Button("Scope").IsHitTestVisible = Button("Scope").Focusable = false;
        }
        Get<Grid>("Hero").MouseLeftButtonDown += delegate(object s, MouseButtonEventArgs e) {
            if (e.ButtonState == MouseButtonState.Pressed) window.DragMove();
        };
        Button("Minimize").Click += delegate { window.WindowState = WindowState.Minimized; };
        Button("Close").Click += delegate { window.Close(); };
        Button("Cancel").Click += delegate { window.Close(); };
        Button("Browse").Click += Browse;
        Button("Install").Click += Install;
        Button("Launch").Click += delegate { Exit(Open); };
        Button("Later").Click += delegate { window.Close(); };
        window.KeyDown += delegate(object s, KeyEventArgs e) {
            if (e.Key == Key.Escape && !installing) window.Close();
        };
        window.Closing += delegate(object s, System.ComponentModel.CancelEventArgs e) { e.Cancel = installing; };
        timer.Interval = TimeSpan.FromMilliseconds(180);
        timer.Tick += CheckParent;
        timer.Start();
    }

    void Browse(object sender, RoutedEventArgs e)
    {
        using (var dialog = new Forms.FolderBrowserDialog()) {
            dialog.Description = "Выбери папку. Chinazes будет установлен в отдельный каталог.";
            dialog.SelectedPath = Path.GetDirectoryName(Get<TextBox>("Folder").Text);
            if (dialog.ShowDialog() != Forms.DialogResult.OK) return;
            string path = dialog.SelectedPath;
            if (!String.Equals(Path.GetFileName(path), folderName, StringComparison.OrdinalIgnoreCase))
                path = Path.Combine(path, folderName);
            var field = Get<TextBox>("Folder");
            field.Text = path;
            field.ToolTip = path;
            field.CaretIndex = field.Text.Length;
            Get<TextBlock>("Warning").Text = "";
        }
    }

    void Validate(string path)
    {
        if (path.Length > 195 || path.Length < 4 || path[1] != ':' || path[2] != '\\' ||
            Path.GetFullPath(path) != path || String.IsNullOrEmpty(Path.GetFileName(path)))
            throw new IOException("Выбери более короткий путь на локальном диске.");
        var drive = new DriveInfo(Path.GetPathRoot(path));
        if (drive.AvailableFreeSpace < bytes) throw new IOException("На диске недостаточно места для установки.");
        if (Directory.Exists(path)) {
            if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
                throw new IOException("Выбери обычную папку без перенаправления.");
            if (!File.Exists(Path.Combine(path, executable)) && Directory.GetFileSystemEntries(path).Length != 0)
                throw new IOException("В папке уже есть файлы. Выбери пустую папку.");
        }
        // Verify write access before NSIS removes an earlier version.
        var existing = new DirectoryInfo(path);
        while (!existing.Exists) existing = existing.Parent;
        using (new FileStream(Path.Combine(existing.FullName, Path.GetRandomFileName()), FileMode.CreateNew,
            FileAccess.Write, FileShare.None, 1, FileOptions.DeleteOnClose)) {}
        foreach (var proc in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(executable))) {
            using (proc) {
                if (proc.SessionId == Process.GetCurrentProcess().SessionId)
                    throw new IOException("Закрой Chinazes и нажми «Установить» ещё раз.");
            }
        }
    }

    void Install(object sender, RoutedEventArgs e)
    {
        if (installing) return;
        try {
            string path = Get<TextBox>("Folder").Text;
            Validate(path);
            string shortcut = Get<CheckBox>("Desktop").IsChecked == true ? "yes" : "no";
            // Publish a complete UTF-16 reply, even for Cyrillic directory names.
            File.WriteAllText(Local("choice.tmp"), "[Setup]\r\nPath=" + path + "\r\nDesktop=" + shortcut + "\r\n",
                System.Text.Encoding.Unicode);
            File.Move(Local("choice.tmp"), Local("choice.ini"));
        } catch (Exception ex) {
            Get<TextBlock>("Warning").Text = ex is IOException ? ex.Message : "Нет доступа к папке. Выбери другую папку.";
            return;
        }
        installing = true;
        Button("Close").IsEnabled = false;
        Get<Grid>("Options").Visibility = Visibility.Collapsed;
        Get<StackPanel>("Busy").Visibility = Visibility.Visible;
        var pulse = Get<Border>("Pulse");
        if (SystemParameters.ClientAreaAnimation) {
            var motion = new DoubleAnimation(0, 351, TimeSpan.FromSeconds(1.1));
            motion.AutoReverse = true;
            motion.RepeatBehavior = RepeatBehavior.Forever;
            motion.EasingFunction = new SineEase { EasingMode = EasingMode.EaseInOut };
            pulse.BeginAnimation(Canvas.LeftProperty, motion);
        }
    }

    void CheckParent(object sender, EventArgs e)
    {
        if (complete) return;
        bool success = installing && File.Exists(Local("complete"));
        if (!success && !parent.HasExited) {
            if (installing && Directory.Exists(Local("7z-out")))
                Get<TextBlock>("Status").Text = "Распаковка и копирование файлов…";
            return;
        }
        timer.Stop();
        if (!installing) { window.Close(); return; }
        complete = true;
        installing = false;
        Button("Close").IsEnabled = true;
        Get<StackPanel>("Busy").Visibility = Visibility.Collapsed;
        Get<Grid>("Finish").Visibility = Visibility.Visible;
        if (success) {
            result = 0;
            Button("Launch").IsDefault = true;
            Button("Launch").Focus();
        } else {
            Get<TextBlock>("Result").Text = "Установка прервана";
            Get<TextBlock>("Summary").Text = "Проверь доступ к папке и свободное место, затем запусти установщик снова.";
            Button("Launch").Visibility = Visibility.Collapsed;
        }
    }
}
